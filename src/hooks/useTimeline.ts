import { useMemo } from 'react'
import { buildTimeline, type TimelineFilter, type TimelineItem } from '../domain/timeline'
import type { CareLog, Observation, Photo, Plant } from '../domain/types'

/**
 * useTimeline（Phase 4 §9）：纯派生视图，不自己取数。
 *
 * 接收页面已加载的 plant / careLogs / observations / photos（单一数据源，
 * 与 Plant Detail 各 tab 共享同一批 hook 实例），由 buildTimeline 纯函数派生；
 * 页面任一数据 reload 后自动重算，不会出现「照片已上传但时间线还是旧快照」的漂移。
 */
export function useTimeline({
  plant,
  careLogs,
  observations,
  photos,
}: {
  plant: Plant | null | undefined
  careLogs: CareLog[]
  observations: Observation[]
  photos: Photo[]
}): TimelineItem[] {
  return useMemo(
    () => (plant ? buildTimeline(plant, careLogs, observations, photos) : []),
    [plant, careLogs, observations, photos],
  )
}

export type { TimelineFilter, TimelineItem }
