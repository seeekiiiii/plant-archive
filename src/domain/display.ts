import type { Plant } from './types'

/** 显示名规则（Master Brief §09）：nickname 有值 → nickname，否则 commonName */
export function displayName(plant: Plant): string {
  return plant.nickname?.trim() || plant.commonName
}
