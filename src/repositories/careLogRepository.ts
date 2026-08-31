import { db } from '../db/db'
import type { CareLog, CareLogType } from '../domain/types'

/**
 * CareLogRepository — 纯数据访问。
 * getRelocationsByPlant 按 date desc、createdAt desc 排序，
 * 供 RelocationService 判断「时间上最新」的 relocation。
 */
export const careLogRepository = {
  async getAll(): Promise<CareLog[]> {
    return db.careLogs.orderBy('date').toArray()
  },

  async getById(id: string): Promise<CareLog | undefined> {
    return db.careLogs.get(id)
  },

  async getByPlant(plantId: string): Promise<CareLog[]> {
    return db.careLogs.where('plantId').equals(plantId).toArray()
  },

  async getByPlantAndType(
    plantId: string,
    type: CareLogType,
  ): Promise<CareLog[]> {
    return db.careLogs
      .where('[plantId+type]')
      .equals([plantId, type])
      .toArray()
  },

  async getRelocationsByPlant(plantId: string): Promise<CareLog[]> {
    const logs = await db.careLogs
      .where('[plantId+type]')
      .equals([plantId, 'relocation'])
      .toArray()
    return logs.sort(
      (a, b) =>
        b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
    )
  },

  async count(): Promise<number> {
    return db.careLogs.count()
  },

  async create(log: CareLog): Promise<void> {
    await db.careLogs.add(log)
  },

  async put(log: CareLog): Promise<void> {
    await db.careLogs.put(log)
  },

  async update(id: string, patch: Partial<CareLog>): Promise<void> {
    await db.careLogs.update(id, patch)
  },

  async remove(id: string): Promise<void> {
    await db.careLogs.delete(id)
  },
}
