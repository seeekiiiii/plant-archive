import type {
  Confidence,
  ObservationType,
  Progress,
  Severity,
} from './types'

/**
 * Observation 类型分组（Phase 3 §2）：
 * - 生长 Growth：新芽 / 新叶 / 展叶 / 开花 / 生长
 * - 变化与问题 Changes/Problems：黄叶 / 焦尖 / 落叶 / 萎蔫 / 虫害 / 病害 / 徒长 / 损伤
 * - 恢复 Recovery：恢复
 * - 其他 More：其他
 *
 * UI 不一次平铺全部类型；分组呈现（与 Care 表单「常用/更多」同构）。
 */

export const GROWTH_OBSERVATION_TYPES: ObservationType[] = [
  'new_shoot',
  'new_leaf',
  'leaf_unfurling',
  'flowering',
  'growth',
]

export const PROBLEM_OBSERVATION_TYPES: ObservationType[] = [
  'yellow_leaf',
  'brown_tip',
  'leaf_drop',
  'wilting',
  'pest',
  'disease',
  'stretching',
  'damage',
]

export const RECOVERY_OBSERVATION_TYPES: ObservationType[] = ['recovery']

export const OTHER_OBSERVATION_TYPES: ObservationType[] = ['other']

export const ALL_OBSERVATION_TYPES: ObservationType[] = [
  ...GROWTH_OBSERVATION_TYPES,
  ...PROBLEM_OBSERVATION_TYPES,
  ...RECOVERY_OBSERVATION_TYPES,
  ...OTHER_OBSERVATION_TYPES,
]

/**
 * 只有问题类 Observation 才提供「Track this issue」（Phase 3 §3）。
 * 普通生长记录（New Leaf / Flowering 等）与 Recovery 绝不强制成为 Issue；
 * 「其他」可能是未列出的问题，允许跟踪。
 */
export function isIssueCapable(type: ObservationType): boolean {
  return PROBLEM_OBSERVATION_TYPES.includes(type) || type === 'other'
}

export const SEVERITIES: Severity[] = [
  'none',
  'low',
  'medium',
  'high',
  'unknown',
]

export const PROGRESSES: Progress[] = [
  'worse',
  'unchanged',
  'improving',
  'recovered',
  'unknown',
]

export const CONFIDENCES: Confidence[] = ['low', 'medium', 'high']

export function isSeverity(v: string | null): v is Severity {
  return v !== null && (SEVERITIES as readonly string[]).includes(v)
}

export function isProgress(v: string | null): v is Progress {
  return v !== null && (PROGRESSES as readonly string[]).includes(v)
}

export function isConfidence(v: string | null): v is Confidence {
  return v !== null && (CONFIDENCES as readonly string[]).includes(v)
}
