import { careLogRepository } from '../repositories/careLogRepository'
import { observationRepository } from '../repositories/observationRepository'
import { photoRepository } from '../repositories/photoRepository'
import { plantRepository } from '../repositories/plantRepository'

/**
 * Archive 统计服务（Phase 5.1）：为 Settings 提供只读的档案概览数据。
 *
 * 为什么存在：SettingsPage 不应直接组合多个 Repository（违反
 * Page → Hook / Service → Repository → Dexie 的边界）。页面只调用本服务，
 * 由服务聚合各 Repository 的计数与照片体积。
 *
 * 体积统计只读取 Photo 元数据里的 sizeBytes 求和，绝不加载任何 Blob（§14）。
 */
export interface ArchiveStats {
  plants: number
  careLogs: number
  observations: number
  photos: number
  photoBytes: number
}

export async function getStats(): Promise<ArchiveStats> {
  const [plants, careLogs, observations, photos] = await Promise.all([
    plantRepository.count(),
    careLogRepository.count(),
    observationRepository.count(),
    photoRepository.count(),
  ])
  // 仅用元数据 sizeBytes 求和；getAll 读的是元数据，不含 Blob。
  const photoRows = await photoRepository.getAll()
  const photoBytes = photoRows.reduce((sum, p) => sum + (p.sizeBytes ?? 0), 0)
  return { plants, careLogs, observations, photos, photoBytes }
}
