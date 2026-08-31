import { useTranslation } from 'react-i18next'
import type { SafetyStatus } from '../domain/types'

/**
 * Pet Safety 三态徽章（§03）。
 * 视觉规则：Unknown 绝不使用 Safe 的样式 —— safe 是唯一的「确认无虞」色，
 * unknown 用中性灰 + 虚线边框，明确表达「尚未查证」而非「没有风险」。
 */
const STYLE: Record<SafetyStatus, string> = {
  safe: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  unsafe: 'border-stone-400 bg-stone-100 text-stone-800',
  unknown: 'border-dashed border-stone-300 bg-transparent text-stone-400',
}

export function PetSafetyBadge({ status }: { status: SafetyStatus }) {
  const { t } = useTranslation()
  return (
    <span
      className={`inline-flex items-center rounded-full border px-3 py-1 text-xs ${STYLE[status]}`}
    >
      {t(`plant.petSafety.${status}`)}
    </span>
  )
}
