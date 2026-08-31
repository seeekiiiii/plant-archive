import { db } from '../db/db'
import type { Space } from '../domain/types'

/**
 * SpaceRepository — 纯数据访问，保留完整层级能力
 * （getPath / getRoots / getChildren），V0.1 无独立 Spaces 页面，
 * 但层级与 currentSpaceId 是核心数据，不作为普通文本简化。
 */
export const spaceRepository = {
  async getAll(): Promise<Space[]> {
    return db.spaces.orderBy('name').toArray()
  },

  async getById(id: string): Promise<Space | undefined> {
    return db.spaces.get(id)
  },

  async getRoots(): Promise<Space[]> {
    // Dexie .equals() 不接受 null，根空间数量级极小，直接 filter
    return db.spaces.filter((s) => s.parentSpaceId === null).toArray()
  },

  async getChildren(parentId: string): Promise<Space[]> {
    return db.spaces.where('parentSpaceId').equals(parentId).toArray()
  },

  async count(): Promise<number> {
    return db.spaces.count()
  },

  /** 从叶子到根：如 [家, 客厅, 植物区]（含自身），未知 id 返回 [] */
  async getPath(spaceId: string | null): Promise<Space[]> {
    if (!spaceId) return []
    const chain: Space[] = []
    const seen = new Set<string>()
    let current = await db.spaces.get(spaceId)
    while (current && !seen.has(current.id)) {
      seen.add(current.id)
      chain.unshift(current)
      current = current.parentSpaceId
        ? await db.spaces.get(current.parentSpaceId)
        : undefined
    }
    return chain
  },

  async create(space: Space): Promise<void> {
    await db.spaces.add(space)
  },

  async update(id: string, patch: Partial<Space>): Promise<void> {
    await db.spaces.update(id, patch)
  },

  async put(space: Space): Promise<void> {
    await db.spaces.put(space)
  },

  async remove(id: string): Promise<void> {
    await db.spaces.delete(id)
  },
}
