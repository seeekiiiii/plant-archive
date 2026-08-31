import type { Plant, SafetyStatus, Space } from './types'
import { displayName } from './display'

/**
 * 纯函数查询层：列表筛选 / 排序 / 空间路径 / 安全性聚合。
 * 无 IO，便于单元测试；页面 Hook 直接复用。
 */

/**
 * 保守聚合 dogSafe / catSafe 为单一展示状态。
 * 规则（§03）：Unknown 永远不能被显示为 Safe。
 * - 任一 unsafe → unsafe
 * - 两者都明确 safe → safe
 * - 其余（含任何 unknown）→ unknown
 */
export function aggregatePetSafety(plant: Plant): SafetyStatus {
  const { dogSafe, catSafe } = plant.petSafety
  if (dogSafe === 'unsafe' || catSafe === 'unsafe') return 'unsafe'
  if (dogSafe === 'safe' && catSafe === 'safe') return 'safe'
  return 'unknown'
}

/** 从叶到根的 Space 链（纯内存，含环保护）；未知 id 返回 [] */
export function spaceChainOf(
  spaceId: string | null,
  spacesById: ReadonlyMap<string, Space>,
): Space[] {
  if (!spaceId) return []
  const chain: Space[] = []
  const seen = new Set<string>()
  let current = spacesById.get(spaceId)
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    chain.unshift(current)
    current = current.parentSpaceId
      ? spacesById.get(current.parentSpaceId)
      : undefined
  }
  return chain
}

export function spacePathNames(
  spaceId: string | null,
  spacesById: ReadonlyMap<string, Space>,
): string[] {
  return spaceChainOf(spaceId, spacesById).map((s) => s.name)
}

export interface PlantListFilter {
  /** 精确匹配 currentSpaceId；null = 不筛选 */
  spaceId: string | null
  /** 聚合后的安全性状态；null = 不筛选 */
  safety: SafetyStatus | null
}

export function filterPlants(
  plants: readonly Plant[],
  filter: PlantListFilter,
): Plant[] {
  return plants.filter((p) => {
    if (filter.spaceId !== null && p.currentSpaceId !== filter.spaceId) {
      return false
    }
    if (filter.safety !== null && aggregatePetSafety(p) !== filter.safety) {
      return false
    }
    return true
  })
}

export type PlantSortKey = 'name' | 'recentlyAdded' | 'recentlyUpdated'

export function sortPlants(
  plants: readonly Plant[],
  key: PlantSortKey,
): Plant[] {
  const list = [...plants]
  switch (key) {
    case 'name':
      return list.sort((a, b) =>
        displayName(a).localeCompare(displayName(b), 'zh-Hans-CN'),
      )
    case 'recentlyAdded':
      return list.sort(
        (a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
      )
    case 'recentlyUpdated':
      return list.sort(
        (a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id),
      )
  }
}
