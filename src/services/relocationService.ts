import { db } from '../db/db'
import { DomainError } from '../domain/errors'
import { newId, nowIso } from '../domain/ids'
import type { CareLog } from '../domain/types'
import { careLogRepository } from '../repositories/careLogRepository'

/**
 * RelocationService — Relocation 同时是「历史事件」+「当前状态」（§19–20）。
 *
 * 统一规则（全部在同一 transaction，任一失败整体 rollback）：
 * - currentSpaceId 始终同步为「时间上最新一条 relocation」的 toSpaceId
 *   （date desc、createdAt desc；补录过去时间的 relocation 不会篡改当前位置）
 * - 删除全部 relocation 后：保持 currentSpaceId 不动，绝不猜测历史位置
 */

export interface RelocateInput {
  plantId: string;
  toSpaceId: string;
  reason?: string | null;
  /** 省略则取当前时间 */
  date?: string;
  /** Phase 4 §6：relocation 记录同样支持附图 */
  photoIds?: string[];
}

export interface UpdateRelocationInput {
  toSpaceId?: string;
  fromSpaceId?: string;
  reason?: string | null;
  notes?: string | null;
  date?: string;
  photoIds?: string[];
}

function dedupe(ids: string[]): string[] {
  return Array.from(new Set(ids))
}

/** 校验照片存在且属于该植物（Phase 4 §6） */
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

async function getRelocationsDesc(plantId: string): Promise<CareLog[]> {
  return careLogRepository.getRelocationsByPlant(plantId)
}

/**
 * 将 Plant.currentSpaceId 同步为时间上最新一条 relocation 的 toSpaceId。
 * - 无任何 relocation：不动（不猜测）
 * - 最新一条的 toSpaceId 与 currentSpaceId 一致：不动（避免无谓的 updatedAt 抖动）
 */
async function syncCurrentSpaceFromLatest(plantId: string, now: string): Promise<void> {
  const relocations = await getRelocationsDesc(plantId)
  const latestTo = relocations[0]?.relocation?.toSpaceId
  if (!latestTo) return

  const plant = await db.plants.get(plantId)
  if (!plant) return
  if (plant.currentSpaceId === latestTo) return

  await db.plants.update(plantId, { currentSpaceId: latestTo, updatedAt: now })
}

export const relocationService = {
  /** 创建 Relocation：写 CareLog + 同步 Plant.currentSpaceId（原子） */
  async relocatePlant(input: RelocateInput): Promise<string> {
    return db.transaction(
      'rw',
      db.plants,
      db.careLogs,
      db.spaces,
      db.photos,
      async () => {
        const plant = await db.plants.get(input.plantId)
        if (!plant) throw new DomainError('PLANT_NOT_FOUND')
        const toSpace = await db.spaces.get(input.toSpaceId)
        if (!toSpace) throw new DomainError('SPACE_NOT_FOUND')

        const photoIds = dedupe(input.photoIds ?? [])
        await assertPhotosBelongToPlant(plant.id, photoIds)

        const now = nowIso()
        const log: CareLog = {
          id: newId(),
          plantId: plant.id,
          type: 'relocation',
          date: input.date ?? now,
          notes: null,
          photoIds,
          watering: null,
          fertilizing: null,
          repotting: null,
          relocation: {
            fromSpaceId: plant.currentSpaceId,
            toSpaceId: toSpace.id,
            reason: input.reason ?? null,
          },
          otherDetails: null,
          createdAt: now,
          updatedAt: now,
        }
        await db.careLogs.add(log)
        // 补录过去时间的 relocation：若已有更晚的记录，当前位置不随之篡改
        await syncCurrentSpaceFromLatest(plant.id, nowIso())
        return log.id
      },
    )
  },

  /**
   * 编辑 relocation（保留 id / createdAt / plantId / type）。
   * 编辑后按「时间上最新一条」重新同步 currentSpaceId：
   * - 若改的是最新一条的 toSpaceId → 位置同步更新
   * - 若修改 date 后最新易主 → 位置重算为新的最新一条的 toSpaceId
   */
  async updateRelocation(
    careLogId: string,
    input: UpdateRelocationInput,
  ): Promise<void> {
    await db.transaction(
      'rw',
      db.plants,
      db.careLogs,
      db.spaces,
      db.photos,
      async () => {
        const log = await db.careLogs.get(careLogId)
        if (!log || log.type !== 'relocation' || !log.relocation) {
          throw new DomainError('RELOCATION_NOT_FOUND')
        }
        if (input.toSpaceId !== undefined) {
          const toSpace = await db.spaces.get(input.toSpaceId)
          if (!toSpace) throw new DomainError('SPACE_NOT_FOUND')
        }

        const photoIds =
          input.photoIds !== undefined ? dedupe(input.photoIds) : log.photoIds
        await assertPhotosBelongToPlant(log.plantId, photoIds)

        const now = nowIso()
        await db.careLogs.put({
          ...log,
          date: input.date ?? log.date,
          notes: input.notes !== undefined ? input.notes : log.notes,
          photoIds,
          relocation: {
            fromSpaceId: input.fromSpaceId ?? log.relocation.fromSpaceId,
            toSpaceId: input.toSpaceId ?? log.relocation.toSpaceId,
            reason: input.reason !== undefined ? input.reason : log.relocation.reason,
          },
          updatedAt: now,
        })
        await syncCurrentSpaceFromLatest(log.plantId, nowIso())
      },
    )
  },

  /**
   * 删除 relocation：
   * - 最新一条 → 恢复上一条 toSpaceId；无上一条 → 保持 currentSpaceId 不动
   * - 非最新 → 仅删除记录，不影响 currentSpaceId
   */
  async deleteRelocation(careLogId: string): Promise<void> {
    await db.transaction('rw', db.plants, db.careLogs, async () => {
      const log = await db.careLogs.get(careLogId)
      if (!log || log.type !== 'relocation' || !log.relocation) {
        throw new DomainError('RELOCATION_NOT_FOUND')
      }

      await db.careLogs.delete(careLogId)
      await syncCurrentSpaceFromLatest(log.plantId, nowIso())
    })
  },
}
