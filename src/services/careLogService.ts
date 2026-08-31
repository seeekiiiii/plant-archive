import { db } from '../db/db'
import { DomainError } from '../domain/errors'
import { newId, nowIso } from '../domain/ids'
import type {
  CareLog,
  CareLogType,
  FertilizingDetails,
  RepottingDetails,
  WateringDetails,
} from '../domain/types'
import { relocationService } from './relocationService'

/**
 * CareLogService — 养护记录的业务边界（§16–18）。
 *
 * 规则：
 * - Quick Water（§17）：一次点击即保存 plantId + type=watering + date=now，
 *   绝不先打开完整表单；详情随后通过 updateCareLog 补充。
 * - 编辑（§7）：保留 id / plantId / type / createdAt，仅更新 updatedAt；
 *   type 与 plantId 不允许修改。
 * - Relocation 不走本 Service 的 create/update：必须通过 relocationService
 *   以保证 currentSpaceId 同事务一致；delete 委托 relocationService。
 * - 删除失败：异常向上抛出，原数据保留。
 */

export interface CareLogInput {
  type: CareLogType
  /** 完整 ISO datetime，不是只有日期（§16） */
  date: string
  notes: string | null
  watering?: WateringDetails | null
  fertilizing?: FertilizingDetails | null
  repotting?: RepottingDetails | null
  otherDetails?: string | null
  /** Phase 4 §6：养护附图（须属于该植物） */
  photoIds?: string[]
}

export interface CareLogPatch {
  date?: string
  notes?: string | null
  watering?: WateringDetails | null
  fertilizing?: FertilizingDetails | null
  repotting?: RepottingDetails | null
  otherDetails?: string | null
  photoIds?: string[]
}

function trimToNull(v: string | null | undefined): string | null {
  const s = v?.trim()
  return s ? s : null
}

/** 去重并保持顺序 */
function dedupe(ids: string[]): string[] {
  return Array.from(new Set(ids))
}

/** 校验照片存在且属于该植物（Phase 4 §6：photoIds + repotting.rootPhotoIds） */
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

export const careLogService = {
  /**
   * Quick Water：一键记录浇水。
   * 返回新记录 id，供「添加详情」继续补充 WateringDetails。
   */
  async quickWater(plantId: string): Promise<string> {
    const plant = await db.plants.get(plantId)
    if (!plant) throw new DomainError('PLANT_NOT_FOUND')

    const now = nowIso()
    const log: CareLog = {
      id: newId(),
      plantId,
      type: 'watering',
      date: now,
      notes: null,
      photoIds: [],
      watering: null,
      fertilizing: null,
      repotting: null,
      relocation: null,
      otherDetails: null,
      createdAt: now,
      updatedAt: now,
    }
    await db.transaction('rw', db.careLogs, async () => {
      await db.careLogs.add(log)
    })
    return log.id
  },

  /** 创建养护记录（relocation 除外）。 */
  async createCareLog(plantId: string, input: CareLogInput): Promise<string> {
    if (input.type === 'relocation') {
      throw new DomainError('RELOCATION_USES_RELOCATION_SERVICE')
    }
    if (!input.date) throw new DomainError('DATE_REQUIRED')

    const plant = await db.plants.get(plantId)
    if (!plant) throw new DomainError('PLANT_NOT_FOUND')

    const photoIds = dedupe(input.photoIds ?? [])
    const rootPhotoIds = dedupe(input.repotting?.rootPhotoIds ?? [])

    const now = nowIso()
    const log: CareLog = {
      id: newId(),
      plantId,
      type: input.type,
      date: input.date,
      notes: trimToNull(input.notes),
      photoIds,
      watering: input.watering ?? null,
      fertilizing: input.fertilizing ?? null,
      repotting: input.repotting ? { ...input.repotting, rootPhotoIds } : null,
      relocation: null,
      otherDetails: trimToNull(input.otherDetails ?? null),
      createdAt: now,
      updatedAt: now,
    }
    await db.transaction('rw', db.careLogs, db.photos, async () => {
      await assertPhotosBelongToPlant(plantId, [...photoIds, ...rootPhotoIds])
      await db.careLogs.add(log)
    })
    return log.id
  },

  /**
   * 编辑养护记录（relocation 除外）。
   * 保留 id / plantId / type / createdAt，仅更新 updatedAt。
   */
  async updateCareLog(careLogId: string, patch: CareLogPatch): Promise<void> {
    const existing = await db.careLogs.get(careLogId)
    if (!existing) throw new DomainError('CARE_LOG_NOT_FOUND')
    if (existing.type === 'relocation') {
      throw new DomainError('RELOCATION_USES_RELOCATION_SERVICE')
    }

    await db.transaction('rw', db.careLogs, db.photos, async () => {
      const log = await db.careLogs.get(careLogId)
      if (!log) throw new DomainError('CARE_LOG_NOT_FOUND')
      const photoIds =
        patch.photoIds !== undefined ? dedupe(patch.photoIds) : log.photoIds
      const rootPhotoIds =
        patch.repotting?.rootPhotoIds !== undefined
          ? dedupe(patch.repotting.rootPhotoIds)
          : (log.repotting?.rootPhotoIds ?? [])
      await assertPhotosBelongToPlant(log.plantId, [...photoIds, ...rootPhotoIds])
      await db.careLogs.put({
        ...log,
        date: patch.date ?? log.date,
        notes: patch.notes !== undefined ? trimToNull(patch.notes) : log.notes,
        photoIds,
        watering: patch.watering !== undefined ? patch.watering : log.watering,
        fertilizing:
          patch.fertilizing !== undefined ? patch.fertilizing : log.fertilizing,
        repotting:
          patch.repotting !== undefined
            ? patch.repotting
              ? { ...patch.repotting, rootPhotoIds }
              : null
            : log.repotting,
        otherDetails:
          patch.otherDetails !== undefined
            ? trimToNull(patch.otherDetails)
            : log.otherDetails,
        // 保留：id / plantId / type / createdAt
        updatedAt: nowIso(),
      })
    })
  },

  /** 删除养护记录；relocation 委托 relocationService 以维护位置一致性。 */
  async deleteCareLog(careLogId: string): Promise<void> {
    const existing = await db.careLogs.get(careLogId)
    if (!existing) throw new DomainError('CARE_LOG_NOT_FOUND')

    if (existing.type === 'relocation') {
      await relocationService.deleteRelocation(careLogId)
      return
    }
    await db.transaction('rw', db.careLogs, async () => {
      await db.careLogs.delete(careLogId)
    })
  },

  async getById(careLogId: string): Promise<CareLog | undefined> {
    return db.careLogs.get(careLogId)
  },
}
