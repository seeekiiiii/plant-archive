import { db } from '../db/db'
import type { Plant } from '../domain/types'

/**
 * PlantRepository — 纯数据访问，不做业务规则。
 * 注意：不自动维护 updatedAt，由调用方（Service / Hook）显式传入。
 */
export const plantRepository = {
  async getAll(): Promise<Plant[]> {
    return db.plants.orderBy('createdAt').toArray()
  },

  async getById(id: string): Promise<Plant | undefined> {
    return db.plants.get(id)
  },

  async getByIds(ids: string[]): Promise<Plant[]> {
    return db.plants.bulkGet(ids).then((list) =>
      list.filter((p): p is Plant => p !== undefined),
    )
  },

  async getBySpace(spaceId: string): Promise<Plant[]> {
    return db.plants.where('currentSpaceId').equals(spaceId).toArray()
  },

  async count(): Promise<number> {
    return db.plants.count()
  },

  async create(plant: Plant): Promise<void> {
    await db.plants.add(plant)
  },

  async update(id: string, patch: Partial<Plant>): Promise<void> {
    await db.plants.update(id, patch)
  },

  /** 全量覆盖（编辑表单提交用） */
  async put(plant: Plant): Promise<void> {
    await db.plants.put(plant)
  },

  async remove(id: string): Promise<void> {
    await db.plants.delete(id)
  },
}
