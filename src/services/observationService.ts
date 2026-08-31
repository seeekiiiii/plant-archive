import { db } from '../db/db'
import { DomainError } from '../domain/errors'
import { newId, nowIso } from '../domain/ids'
import { isIssueCapable } from '../domain/observationOptions'
import {
  aggregateIssue,
  byDateAsc,
  rechainAndRecalc,
  type IssueAggregate,
} from '../domain/issueQueries'
import type {
  ISODate,
  Learning,
  Observation,
  ObservationType,
  Progress,
  Severity,
} from '../domain/types'
import { observationRepository } from '../repositories/observationRepository'

/**
 * ObservationService — 观察记录与 Issue 聚合的业务边界（Phase 3）。
 *
 * 核心规则：
 * - 普通 Observation（issueId=null, status=null）与 Issue 严格分开（§3）；
 *   只有问题类类型允许 Track as Issue，用户主动开启后才生成 issueId + status=open。
 * - Issue 是聚合视图，无独立表（§6）：状态由最新 Observation 决定。
 * - Follow-up 自动继承 plantId / issueId / followUpToObservationId（§9）。
 * - Resolve 不修改旧记录：新增 type=recovery / progress=recovered / status=resolved（§10）。
 * - 编辑不允许改 plantId / issueId / followUpToObservationId（§13）。
 * - 删除：唯一记录 → issue 自然消失；第一条 → 剩余最早成为新起点；中间 → 后续重连；
 *   最新 resolved → 按剩余最新重算状态，status 为空 fallback = monitoring（§14）。
 * - actionTaken 保留自由文本，绝不自动创建 CareLog（§16）。
 */

function trimToNull(v: string | null | undefined): string | null {
  const s = v?.trim()
  return s ? s : null
}

/** 去重并保持顺序 */
function dedupe(ids: string[]): string[] {
  return Array.from(new Set(ids))
}

/** 校验照片存在且属于该植物（Phase 4 §5：不允许 dangling / 跨植物引用） */
async function assertPhotosBelongToPlant(
  plantId: string,
  photoIds: string[],
): Promise<void> {
  if (photoIds.length === 0) return
  const photos = await db.photos.bulkGet(dedupe(photoIds))
  for (const p of photos) {
    if (!p) throw new DomainError('PHOTO_NOT_FOUND')
    if (p.plantId !== plantId) throw new DomainError('PHOTO_NOT_OF_PLANT')
  }
}

export interface ObservationCreateInput {
  type: ObservationType
  /** 省略则取当前时间 */
  date?: string
  severity?: Severity | null
  progress?: Progress | null
  description?: string | null
  hypothesis?: string | null
  actionTaken?: string | null
  followUpDate?: ISODate | null
  result?: string | null
  learning?: Learning | null
  /** Phase 4 §5：观察附图（须属于该植物） */
  photoIds?: string[]
}

export interface FollowUpInput {
  plantId: string
  issueId: string
  /** 被跟进的 Observation id（默认最新一条，由 Issue Detail 提供） */
  followUpToObservationId: string
  date?: string
  severity?: Severity | null
  progress?: Progress | null
  description?: string | null
  hypothesis?: string | null
  actionTaken?: string | null
  followUpDate?: ISODate | null
  photoIds?: string[]
}

export interface ResolveInput {
  date?: string
  result?: string | null
  learning?: Learning | null
  photoIds?: string[]
}

export interface ObservationPatch {
  date?: string
  severity?: Severity | null
  progress?: Progress | null
  description?: string | null
  hypothesis?: string | null
  actionTaken?: string | null
  followUpDate?: ISODate | null
  result?: string | null
  learning?: Learning | null
  /** Phase 4 §5：编辑允许增删附图（Remove relation ≠ 删除 Photo） */
  photoIds?: string[]
}

export const observationService = {
  /**
   * 创建普通 Observation（§1 / §3）。
   * trackAsIssue 仅在用户主动开启时生效：生成 issueId（UUID）+ status=open。
   * 非问题类类型（生长/恢复）拒绝跟踪。
   */
  async createObservation(
    plantId: string,
    input: ObservationCreateInput,
    options?: { trackAsIssue?: boolean },
  ): Promise<string> {
    const track = options?.trackAsIssue === true
    if (track && !isIssueCapable(input.type)) {
      throw new DomainError('ISSUE_NOT_ALLOWED_FOR_TYPE')
    }
    const now = nowIso()
    const observation: Observation = {
      id: newId(),
      plantId,
      type: input.type,
      date: input.date ?? now,
      severity: input.severity ?? null,
      progress: input.progress ?? null,
      description: trimToNull(input.description),
      photoIds: dedupe(input.photoIds ?? []),
      hypothesis: trimToNull(input.hypothesis),
      actionTaken: trimToNull(input.actionTaken),
      result: trimToNull(input.result),
      issueId: track ? newId() : null,
      followUpToObservationId: null,
      followUpDate: input.followUpDate ?? null,
      status: track ? 'open' : null,
      learning: input.learning ?? null,
      createdAt: now,
      updatedAt: now,
    }
    await db.transaction('rw', db.plants, db.observations, db.photos, async () => {
      const plant = await db.plants.get(plantId)
      if (!plant) throw new DomainError('PLANT_NOT_FOUND')
      await assertPhotosBelongToPlant(plantId, observation.photoIds)
      await db.observations.add(observation)
    })
    return observation.id
  },

  /** Track as Issue：为已保存的问题类 Observation 开启跟踪（§3）。 */
  async trackAsIssue(observationId: string): Promise<string> {
    const observation = await db.observations.get(observationId)
    if (!observation) throw new DomainError('OBSERVATION_NOT_FOUND')
    if (observation.issueId) {
      throw new DomainError('ISSUE_ALREADY_TRACKED')
    }
    if (!isIssueCapable(observation.type)) {
      throw new DomainError('ISSUE_NOT_ALLOWED_FOR_TYPE')
    }
    const issueId = newId()
    await db.transaction('rw', db.observations, async () => {
      const current = await db.observations.get(observationId)
      if (!current) throw new DomainError('OBSERVATION_NOT_FOUND')
      if (current.issueId) throw new DomainError('ISSUE_ALREADY_TRACKED')
      await db.observations.put({
        ...current,
        issueId,
        status: 'open',
        updatedAt: nowIso(),
      })
    })
    return issueId
  },

  /** Follow-up（§9）：自动继承 plantId / issueId / type / followUpToObservationId。 */
  async createFollowUp(input: FollowUpInput): Promise<string> {
    return db.transaction(
      'rw',
      db.plants,
      db.observations,
      db.photos,
      async () => {
        const plant = await db.plants.get(input.plantId)
        if (!plant) throw new DomainError('PLANT_NOT_FOUND')

        const target = await db.observations.get(
          input.followUpToObservationId,
        )
        // issueId 不允许跨 Plant 复用：目标记录必须属于该植物且属于该 issue
        if (
          !target ||
          target.plantId !== input.plantId ||
          target.issueId !== input.issueId
        ) {
          throw new DomainError('ISSUE_NOT_FOUND')
        }

        const photoIds = dedupe(input.photoIds ?? [])
        await assertPhotosBelongToPlant(input.plantId, photoIds)

        const now = nowIso()
        const observation: Observation = {
          id: newId(),
          plantId: input.plantId,
          type: target.type,
          date: input.date ?? now,
          severity: input.severity ?? null,
          progress: input.progress ?? null,
          description: trimToNull(input.description),
          photoIds,
          hypothesis: trimToNull(input.hypothesis),
          actionTaken: trimToNull(input.actionTaken),
          result: null,
          issueId: input.issueId,
          followUpToObservationId: target.id,
          followUpDate: input.followUpDate ?? null,
          status: null,
          learning: null,
          createdAt: now,
          updatedAt: now,
        }
        await db.observations.add(observation)
        return observation.id
      },
    )
  },

  /**
   * Resolve Issue（§10）：不修改旧 Observation。
   * 新增 type=recovery / progress=recovered / status=resolved，可填 result + learning。
   */
  async resolveIssue(
    plantId: string,
    issueId: string,
    input: ResolveInput,
  ): Promise<string> {
    return db.transaction('rw', db.plants, db.observations, db.photos, async () => {
      const plant = await db.plants.get(plantId)
      if (!plant) throw new DomainError('PLANT_NOT_FOUND')

      const all = await observationRepository.getByIssueId(plantId, issueId)
      if (all.length === 0) throw new DomainError('ISSUE_NOT_FOUND')
      const sorted = [...all].sort(byDateAsc)
      const latest = sorted[sorted.length - 1]

      const photoIds = dedupe(input.photoIds ?? [])
      await assertPhotosBelongToPlant(plantId, photoIds)

      const now = nowIso()
      const observation: Observation = {
        id: newId(),
        plantId,
        type: 'recovery',
        date: input.date ?? now,
        severity: null,
        progress: 'recovered',
        description: null,
        photoIds,
        hypothesis: null,
        actionTaken: null,
        result: trimToNull(input.result),
        issueId,
        followUpToObservationId: latest.id,
        followUpDate: null,
        status: 'resolved',
        learning: input.learning ?? null,
        createdAt: now,
        updatedAt: now,
      }
      await db.observations.add(observation)
      return observation.id
    })
  },

  /** 编辑（§13）：只允许列出的字段；plantId/type/issueId/followUpToObservationId/status 不可改。 */
  async updateObservation(
    observationId: string,
    patch: ObservationPatch,
  ): Promise<void> {
    return db.transaction('rw', db.observations, db.photos, async () => {
      const existing = await db.observations.get(observationId)
      if (!existing) throw new DomainError('OBSERVATION_NOT_FOUND')
      const photoIds =
        patch.photoIds !== undefined ? dedupe(patch.photoIds) : existing.photoIds
      await assertPhotosBelongToPlant(existing.plantId, photoIds)
      await db.observations.put({
        ...existing,
        date: patch.date ?? existing.date,
        severity: patch.severity !== undefined ? patch.severity : existing.severity,
        progress: patch.progress !== undefined ? patch.progress : existing.progress,
        description:
          patch.description !== undefined
            ? trimToNull(patch.description)
            : existing.description,
        hypothesis:
          patch.hypothesis !== undefined
            ? trimToNull(patch.hypothesis)
            : existing.hypothesis,
        actionTaken:
          patch.actionTaken !== undefined
            ? trimToNull(patch.actionTaken)
            : existing.actionTaken,
        followUpDate:
          patch.followUpDate !== undefined
            ? patch.followUpDate
            : existing.followUpDate,
        result:
          patch.result !== undefined ? trimToNull(patch.result) : existing.result,
        learning:
          patch.learning !== undefined ? patch.learning : existing.learning,
        photoIds,
        // 保留：id / plantId / type / issueId / followUpToObservationId / status / createdAt
        updatedAt: nowIso(),
      })
    })
  },

  /**
   * 删除（§14）：
   * - 普通 Observation：直接删除
   * - Issue 内删除：同一 transaction 内删除 + 重链剩余 + 重算最新状态
   */
  async deleteObservation(observationId: string): Promise<void> {
    await db.transaction('rw', db.observations, async () => {
      const observation = await db.observations.get(observationId)
      if (!observation) throw new DomainError('OBSERVATION_NOT_FOUND')

      await db.observations.delete(observationId)

      // 普通 Observation：issueId 为 null，删除即完成
      if (!observation.issueId) return

      // Issue 聚合视图维护：重链 + 重算（唯一记录被删 → 剩余为空 → issue 自然消失）
      const remaining = await observationRepository.getByIssueId(
        observation.plantId,
        observation.issueId,
      )
      const changes = rechainAndRecalc(remaining)
      for (const c of changes) {
        await db.observations.put(c)
      }
    })
  },

  /** Issue 聚合视图（§8）；issueId 不属于该 Plant → ISSUE_NOT_FOUND。 */
  async getIssueAggregate(
    plantId: string,
    issueId: string,
  ): Promise<IssueAggregate> {
    const all = await observationRepository.getByIssueId(plantId, issueId)
    if (all.length === 0) throw new DomainError('ISSUE_NOT_FOUND')
    const agg = aggregateIssue(issueId, plantId, all)
    if (!agg) throw new DomainError('ISSUE_NOT_FOUND')
    return agg
  },

  async getObservation(observationId: string): Promise<Observation | undefined> {
    return observationRepository.getById(observationId)
  },
}
