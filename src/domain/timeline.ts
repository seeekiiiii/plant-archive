import type { CareLog, ISODate, Observation, Photo, Plant } from './types'

/**
 * Living Timeline 派生视图（Phase 4 §9–13）。
 *
 * - Timeline 是纯派生视图，不新增表：selector 聚合
 *   acquired（virtual event）+ CareLog + Observation + standalone Photo
 * - 防重复（§11）：被 Care / Observation / Repotting 引用的照片
 *   只随宿主 event 展示，绝不额外生成 standalone Photo event
 * - 排序（§13）：完整 datetime 主键（Newest → Oldest），
 *   secondary sort = createdAt desc → kind 优先级 → id，保证同一
 *   timestamp（如 Issue 初始 Observation / Follow-up / Recovery 同时刻）
 *   下完全 deterministic。
 */

export type TimelineKind = 'acquired' | 'care' | 'observation' | 'photo'
export type TimelineFilter = 'all' | 'care' | 'observation' | 'photos'

export interface TimelineItem {
  /** React key：kind 前缀 + 业务 id（acquired 用 plantId） */
  id: string
  kind: TimelineKind
  /** 排序主键：完整 datetime */
  date: string
  /** 稳定 secondary sort：事件创建时间 */
  createdAt: string
  /** acquired virtual event 负载（仅 kind=acquired 非空） */
  acquired: { date: ISODate; source: string | null } | null
  careLog: CareLog | null
  observation: Observation | null
  photo: Photo | null
}

/** kind 优先级（同 date + createdAt 时保证稳定顺序；低者在前） */
const KIND_RANK: Record<TimelineKind, number> = {
  acquired: 0,
  care: 1,
  observation: 2,
  photo: 3,
}

/**
 * 稳定排序（§13）：date desc → createdAt desc → kind 优先级 → id desc。
 * 任意输入顺序都得到相同结果。
 */
export function timelineSort(a: TimelineItem, b: TimelineItem): number {
  return (
    b.date.localeCompare(a.date) ||
    b.createdAt.localeCompare(a.createdAt) ||
    KIND_RANK[a.kind] - KIND_RANK[b.kind] ||
    b.id.localeCompare(a.id)
  )
}

/** CareLog 引用的全部照片（photoIds + repotting.rootPhotoIds，去重保持顺序） */
export function carePhotoIds(log: CareLog): string[] {
  const root = log.repotting?.rootPhotoIds ?? []
  return Array.from(new Set([...log.photoIds, ...root]))
}

/** Observation 引用的照片 */
export function observationPhotoIds(observation: Observation): string[] {
  return observation.photoIds
}

/** 某照片是否已被任何 CareLog 引用（含 rootPhotoIds） */
function isReferencedByCare(photoId: string, careLogs: readonly CareLog[]): boolean {
  return careLogs.some((l) => carePhotoIds(l).includes(photoId))
}

/** 某照片是否已被任何 Observation 引用 */
function isReferencedByObservation(
  photoId: string,
  observations: readonly Observation[],
): boolean {
  return observations.some((o) => observationPhotoIds(o).includes(photoId))
}

/** 该 timeline item 展示用的照片 id 列表（standalone photo 只含自身） */
export function itemPhotoIds(item: TimelineItem): string[] {
  if (item.photo) return [item.photo.id]
  if (item.careLog) return carePhotoIds(item.careLog)
  if (item.observation) return observationPhotoIds(item.observation)
  return []
}

/**
 * 聚合 Timeline（§9–13）。
 * @param plant 用于 acquired virtual event（acquiredDate != null 才生成）
 * @param careLogs 该植物的全部 CareLog
 * @param observations 该植物的全部 Observation（含 issue 链）
 * @param photos 该植物的全部 Photo 元数据（不含 Blob）
 * @param filter all | care | observation | photos
 */
export function buildTimeline(
  plant: Plant,
  careLogs: readonly CareLog[],
  observations: readonly Observation[],
  photos: readonly Photo[],
  filter: TimelineFilter = 'all',
): TimelineItem[] {
  const items: TimelineItem[] = []

  // 1. Acquired virtual event（§10）：不写数据库，仅派生
  if (plant.acquiredDate) {
    items.push({
      id: `acquired-${plant.id}`,
      kind: 'acquired',
      // ISODate 归一化为完整 datetime，保证与其它事件同排序空间
      date: `${plant.acquiredDate}T00:00:00.000Z`,
      createdAt: plant.createdAt,
      acquired: { date: plant.acquiredDate, source: plant.source },
      careLog: null,
      observation: null,
      photo: null,
    })
  }

  // 2. CareLog events
  for (const log of careLogs) {
    items.push({
      id: `care-${log.id}`,
      kind: 'care',
      date: log.date,
      createdAt: log.createdAt,
      acquired: null,
      careLog: log,
      observation: null,
      photo: null,
    })
  }

  // 3. Observation events（含 issue 初始 / follow-up / recovery，都是 Observation）
  for (const observation of observations) {
    items.push({
      id: `observation-${observation.id}`,
      kind: 'observation',
      date: observation.date,
      createdAt: observation.createdAt,
      acquired: null,
      careLog: null,
      observation,
      photo: null,
    })
  }

  // 4. standalone Photo events（§11 防重复）：仅未被任何 Care/Observation 引用
  for (const photo of photos) {
    const referenced =
      isReferencedByCare(photo.id, careLogs) ||
      isReferencedByObservation(photo.id, observations)
    if (referenced) continue
    items.push({
      id: `photo-${photo.id}`,
      kind: 'photo',
      date: photo.date,
      createdAt: photo.createdAt,
      acquired: null,
      careLog: null,
      observation: null,
      photo,
    })
  }

  const filtered =
    filter === 'all'
      ? items
      : items.filter((item) => {
          if (filter === 'care') return item.kind === 'care'
          if (filter === 'observation') return item.kind === 'observation'
          // photos：有图片的 Care/Observation event + standalone Photo（不重复）
          if (item.kind === 'photo') return true
          return itemPhotoIds(item).length > 0
        })

  return filtered.sort(timelineSort)
}
