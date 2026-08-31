import { db } from '../db/db'
import type { Photo, PhotoBlob } from '../domain/types'

/**
 * PhotoRepository — 元数据与 Blob 分离访问。
 * 所有读路径只碰元数据；getBlob 单独按需读取，绝不在列表查询中触 Blob。
 */
export const photoRepository = {
  async getById(id: string): Promise<Photo | undefined> {
    return db.photos.get(id)
  },

  async getByPlant(plantId: string): Promise<Photo[]> {
    return db.photos
      .where('plantId')
      .equals(plantId)
      .toArray()
      .then((list) => list.sort((a, b) => b.date.localeCompare(a.date)))
  },

  async getByIds(ids: string[]): Promise<Photo[]> {
    return db.photos.bulkGet(ids).then((list) =>
      list.filter((p): p is Photo => p !== undefined),
    )
  },

  /** 按需读取原始 Blob（不缓存到内存） */
  async getBlob(photoId: string): Promise<Blob | undefined> {
    const row = await db.photoBlobs.get(photoId)
    return row?.blob
  },

  /** 批量按需读取 Blob（列表封面 / Timeline 只取当前 UI 需要的 id，§16） */
  async getBlobsByIds(photoIds: string[]): Promise<(PhotoBlob | undefined)[]> {
    if (photoIds.length === 0) return []
    return db.photoBlobs.bulkGet([...new Set(photoIds)])
  },

  async count(): Promise<number> {
    return db.photos.count()
  },

  /** 导出用：读取全部 Photo 元数据（不含 Blob） */
  async getAll(): Promise<Photo[]> {
    return db.photos.toArray()
  },

  /** 导出用：读取全部原始 Blob（只读，不缓存） */
  async getAllBlobs(): Promise<PhotoBlob[]> {
    return db.photoBlobs.toArray()
  },

  async create(photo: Photo, blob: Blob): Promise<void> {
    await db.transaction('rw', db.photos, db.photoBlobs, async () => {
      await db.photos.add(photo)
      await db.photoBlobs.add({ photoId: photo.id, blob })
    })
  },

  async put(photo: Photo): Promise<void> {
    await db.photos.put(photo)
  },

  /** 删除元数据 + Blob（供 PhotoService 在事务内调用） */
  async removeWithBlob(photoId: string): Promise<void> {
    await db.photos.delete(photoId)
    await db.photoBlobs.delete(photoId)
  },
}
