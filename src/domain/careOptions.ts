import type { CareLogType } from './types'

/**
 * Care 类型分组（§16 / Phase 2 #3）：
 * 高频类型直接可见，低频类型收进「更多」，避免 11 个按钮一次平铺。
 */
export const COMMON_CARE_TYPES: CareLogType[] = [
  'watering',
  'fertilizing',
  'pruning',
  'repotting',
  'relocation',
]

export const MORE_CARE_TYPES: CareLogType[] = [
  'soil_change',
  'leaf_cleaning',
  'pest_treatment',
  'support_added',
  'propagation',
  'other',
]

export const ALL_CARE_TYPES: CareLogType[] = [
  ...COMMON_CARE_TYPES,
  ...MORE_CARE_TYPES,
]

/** 浇水前基质状态：存储语言无关 key，渲染时经 i18n（未知值原样显示） */
export const SOIL_CONDITIONS = ['dry', 'slightly_moist', 'moist', 'wet'] as const
export type SoilCondition = (typeof SOIL_CONDITIONS)[number]

/** 盆重感觉 */
export const POT_WEIGHTS = ['very_light', 'light', 'moderate', 'heavy'] as const
export type PotWeight = (typeof POT_WEIGHTS)[number]

export function isSoilCondition(v: string | null): v is SoilCondition {
  return v !== null && (SOIL_CONDITIONS as readonly string[]).includes(v)
}

export function isPotWeight(v: string | null): v is PotWeight {
  return v !== null && (POT_WEIGHTS as readonly string[]).includes(v)
}
