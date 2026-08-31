import JSZip from 'jszip'
import { careLogRepository } from '../repositories/careLogRepository'
import { observationRepository } from '../repositories/observationRepository'
import { photoRepository } from '../repositories/photoRepository'
import { plantRepository } from '../repositories/plantRepository'
import { spaceRepository } from '../repositories/spaceRepository'
import { nowIso } from '../domain/ids'
import {
  APP_VERSION,
  EXPORT_FORMAT,
  ExportBlockedError,
  SCHEMA_VERSION,
  type ExportPhoto,
  type Manifest,
} from '../domain/exportTypes'
import {
  toCareLogsCsv,
  toObservationsCsv,
  toPlantsCsv,
  toSpacesCsv,
} from '../domain/csv'
import type {
  CareLog,
  Observation,
  Photo,
  PhotoBlob,
  PhotoMimeType,
  Plant,
  Space,
} from '../domain/types'

/**
 * Export Service（Phase 5 / 5.1）：在浏览器本地生成完整 ZIP Backup。
 *
 * 只读操作：load → validate → build，全程不调用任何写操作，
 * 不更新 updatedAt、不修改 storageKey、不修复/不删孤儿数据（§4, §10）。
 *
 * 快照式设计（§2）：整个导出流程只从数据库读取一次（loadArchiveSnapshot），
 * 得到的 ArchiveSnapshot 同时交给 validateArchiveSnapshot 与 buildArchive 使用，
 * 校验与真正导出是「同一份内存数据」，绝不会先读一遍校验、再读一遍导出。
 *
 * 结构：
 *   manifest.json
 *   data/{plants,spaces,care_logs,observations,photos}.json
 *   csv/{plants,spaces,care_logs,observations}.csv
 *   plants/<plantId>/{profile.json,care_log.csv,observations.csv,photos/<...>}
 */

const EXT_BY_MIME: Record<PhotoMimeType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

/** 非法文件名字符：/ \ : * ? " < > | 以及控制字符 */
// eslint-disable-next-line no-control-regex -- 显式排除控制字符是预期行为
const UNSAFE_FILENAME_CHARS = /[\\/:*?"<>|\x00-\x1f]/g

/** 清洗原文件名用于 ZIP 内路径（保留可读性，避免破坏 ZIP 结构） */
export function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(UNSAFE_FILENAME_CHARS, '_')
    .replace(/\s+/g, '_')
    .replace(/\.+$/, '')
    .trim()
  return cleaned.length > 0 ? cleaned.slice(0, 80) : 'photo'
}

/** 去掉扩展名（用于把原名嵌进 ZIP 文件名） */
function stripExt(name: string): string {
  const i = name.lastIndexOf('.')
  return i > 0 ? name.slice(0, i) : name
}

function extForMime(mime: PhotoMimeType): string {
  return EXT_BY_MIME[mime] ?? 'bin'
}

/**
 * 计算单张照片在 ZIP 内的路径（§4, §5）：
 *   plants/<plantId>/photos/<photoId>-<清洗后的原名>.<ext>
 * photoId 前缀保证唯一（两照片同名也不会互相覆盖）；usedPaths 做二次去重防御。
 */
export function photoZipPath(
  photo: Photo,
  usedPaths: Set<string>,
): string {
  const base = sanitizeFileName(stripExt(photo.originalFileName)) || 'photo'
  const ext = extForMime(photo.mimeType)
  const dir = `plants/${photo.plantId}/photos`
  let candidate = `${dir}/${photo.id}-${base}.${ext}`
  if (usedPaths.has(candidate)) {
    let n = 2
    while (usedPaths.has(`${dir}/${photo.id}-${base}-${n}.${ext}`)) n++
    candidate = `${dir}/${photo.id}-${base}-${n}.${ext}`
  }
  usedPaths.add(candidate)
  return candidate
}

/**
 * 当次导出的内存快照（§2, §4）：只读副本，绝不写回数据库，也不二次读取。
 */
export interface ArchiveSnapshot {
  plants: Plant[]
  spaces: Space[]
  careLogs: CareLog[]
  observations: Observation[]
  photos: Photo[]
  blobs: PhotoBlob[]
}

/**
 * 一次性读取全部实体（整个导出流程只调用一次，§2）。
 * 返回的内存快照随后同时用于校验与组装，避免「校验读一次、导出再读一次」。
 */
export async function loadArchiveSnapshot(): Promise<ArchiveSnapshot> {
  const [plants, spaces, careLogs, observations, photos, blobs] = await Promise.all([
    plantRepository.getAll(),
    spaceRepository.getAll(),
    careLogRepository.getAll(),
    observationRepository.getAll(),
    photoRepository.getAll(),
    photoRepository.getAllBlobs(),
  ])
  return { plants, spaces, careLogs, observations, photos, blobs }
}

/**
 * 校验快照完整性（纯函数，不读数据库，§9）。
 * 返回错误摘要列表（空 = 可安全导出）。严重引用错误由调用方决定阻止导出。
 *
 * 同时检查：每个 Photo 必须存在对应 PhotoBlob —— 缺失即视为数据不可恢复（§3）。
 */
export function validateArchiveSnapshot(snapshot: ArchiveSnapshot): string[] {
  const issues: string[] = []
  const spaceIds = new Set(snapshot.spaces.map((s) => s.id))
  const plantIds = new Set(snapshot.plants.map((p) => p.id))
  const blobIds = new Set(snapshot.blobs.map((b) => b.photoId))

  // 每株植物的照片集合（coverPhotoId 必须属于本植物）
  const photosByPlant = new Map<string, Set<string>>()
  for (const p of snapshot.photos) {
    const set = photosByPlant.get(p.plantId) ?? new Set<string>()
    set.add(p.id)
    photosByPlant.set(p.plantId, set)
  }

  for (const plant of snapshot.plants) {
    if (plant.currentSpaceId !== null && !spaceIds.has(plant.currentSpaceId)) {
      issues.push(`Plant ${plant.id} 的 currentSpaceId 指向不存在的 Space ${plant.currentSpaceId}`)
    }
    if (plant.coverPhotoId !== null) {
      const owned = photosByPlant.get(plant.id)
      if (!owned || !owned.has(plant.coverPhotoId)) {
        issues.push(`Plant ${plant.id} 的 coverPhotoId 指向不存在 / 不属于本植物的 Photo ${plant.coverPhotoId}`)
      }
    }
  }

  for (const log of snapshot.careLogs) {
    if (!plantIds.has(log.plantId)) {
      issues.push(`CareLog ${log.id} 的 plantId 指向不存在的 Plant ${log.plantId}`)
    }
    for (const pid of log.photoIds) {
      if (!snapshot.photos.some((p) => p.id === pid)) {
        issues.push(`CareLog ${log.id} 引用了不存在的 Photo ${pid}`)
      }
    }
    if (log.repotting) {
      for (const pid of log.repotting.rootPhotoIds) {
        if (!snapshot.photos.some((p) => p.id === pid)) {
          issues.push(`CareLog ${log.id} 的 rootPhotoIds 引用了不存在的 Photo ${pid}`)
        }
      }
    }
  }

  for (const obs of snapshot.observations) {
    if (!plantIds.has(obs.plantId)) {
      issues.push(`Observation ${obs.id} 的 plantId 指向不存在的 Plant ${obs.plantId}`)
    }
    for (const pid of obs.photoIds) {
      if (!snapshot.photos.some((p) => p.id === pid)) {
        issues.push(`Observation ${obs.id} 引用了不存在的 Photo ${pid}`)
      }
    }
  }

  for (const photo of snapshot.photos) {
    if (!plantIds.has(photo.plantId)) {
      issues.push(`Photo ${photo.id} 的 plantId 指向不存在的 Plant ${photo.plantId}`)
    }
    if (!blobIds.has(photo.id)) {
      issues.push(`Photo ${photo.id} 缺少对应的 PhotoBlob（原图数据丢失）`)
    }
  }

  return issues
}

/**
 * 便捷校验入口：读取一次快照后校验（供「只校验不导出」的场景使用）。
 * 与 exportArchive 共用 loadArchiveSnapshot，不会重复读取数据库。
 */
export async function validateExport(): Promise<string[]> {
  const snapshot = await loadArchiveSnapshot()
  return validateArchiveSnapshot(snapshot)
}

export interface ExportResult {
  blob: Blob
  filename: string
  manifest: Manifest
}

/** 由 exportedAt 生成下载文件名 plants-export-YYYY-MM-DD.zip */
export function exportFileName(exportedAt: string = nowIso()): string {
  return `plants-export-${exportedAt.slice(0, 10)}.zip`
}

/**
 * 由快照构建完整备份 ZIP（不再读取数据库，§2）。
 * 合法快照中每个 Photo 必须存在对应 PhotoBlob；若缺失直接抛错（绝不静默跳过，§3）。
 * 仅当快照通过 validateArchiveSnapshot 时本函数才会被调用，但此处仍做防御性硬失败。
 */
export async function buildArchive(snapshot: ArchiveSnapshot): Promise<ExportResult> {
  // 照片路径 + ExportPhoto DTO（附加 filePath，绝不携带 Blob）
  const usedPaths = new Set<string>()
  const pathByPhotoId = new Map<string, string>()
  for (const p of snapshot.photos) pathByPhotoId.set(p.id, photoZipPath(p, usedPaths))
  const exportPhotos: ExportPhoto[] = snapshot.photos.map((p) => ({
    ...p,
    filePath: pathByPhotoId.get(p.id)!,
  }))

  const manifest: Manifest = {
    format: EXPORT_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: nowIso(),
    appVersion: APP_VERSION,
    entityCounts: {
      plants: snapshot.plants.length,
      spaces: snapshot.spaces.length,
      careLogs: snapshot.careLogs.length,
      observations: snapshot.observations.length,
      photos: snapshot.photos.length,
    },
  }

  const zip = new JSZip()
  zip.file('manifest.json', JSON.stringify(manifest, null, 2))
  zip.file('data/plants.json', JSON.stringify(snapshot.plants, null, 2))
  zip.file('data/spaces.json', JSON.stringify(snapshot.spaces, null, 2))
  zip.file('data/care_logs.json', JSON.stringify(snapshot.careLogs, null, 2))
  zip.file('data/observations.json', JSON.stringify(snapshot.observations, null, 2))
  zip.file('data/photos.json', JSON.stringify(exportPhotos, null, 2))

  zip.file('csv/plants.csv', toPlantsCsv(snapshot.plants))
  zip.file('csv/spaces.csv', toSpacesCsv(snapshot.spaces))
  zip.file('csv/care_logs.csv', toCareLogsCsv(snapshot.careLogs))
  zip.file('csv/observations.csv', toObservationsCsv(snapshot.observations))

  // 每株植物的人类可读目录（冗余但值得，§8）
  for (const plant of snapshot.plants) {
    const plantLogs = snapshot.careLogs.filter((l) => l.plantId === plant.id)
    const plantObs = snapshot.observations.filter((o) => o.plantId === plant.id)
    zip.file(`plants/${plant.id}/profile.json`, JSON.stringify(plant, null, 2))
    zip.file(`plants/${plant.id}/care_log.csv`, toCareLogsCsv(plantLogs))
    zip.file(`plants/${plant.id}/observations.csv`, toObservationsCsv(plantObs))
  }

  // 原始照片：从快照内的 photoBlobs 读，不压缩不转码，字节保真。
  // 统一转为 ArrayBuffer 再加入 ZIP（浏览器与 Node 环境均被 JSZip 支持，Blob 在 Node 端不被接受）。
  const blobByPhotoId = new Map(snapshot.blobs.map((b) => [b.photoId, b.blob]))
  for (const p of snapshot.photos) {
    const blob = blobByPhotoId.get(p.id)
    if (!blob) {
      // 防御性硬失败：合法快照中每个 Photo 必有其 Blob；
      // 绝不允许生成「少照片却显示 Backup ready」的 ZIP（§3）。
      throw new ExportBlockedError([`Photo ${p.id} 缺少对应的 PhotoBlob（构建阶段发现，已阻止导出）`])
    }
    const buf = await blob.arrayBuffer()
    zip.file(pathByPhotoId.get(p.id)!, buf)
  }

  const blob = await zip.generateAsync({ type: 'blob' })
  return { blob, filename: exportFileName(manifest.exportedAt), manifest }
}

/**
 * 导出完整备份（只读，§10）：
 *   load 快照（一次读取）→ validate 同一份快照 → build 同一份快照。
 * 若 validateArchiveSnapshot 发现严重引用错误（含缺失 PhotoBlob），抛出 ExportBlockedError（带错误摘要）。
 */
export async function exportArchive(): Promise<ExportResult> {
  const snapshot = await loadArchiveSnapshot()
  const issues = validateArchiveSnapshot(snapshot)
  if (issues.length > 0) throw new ExportBlockedError(issues)
  return buildArchive(snapshot)
}
