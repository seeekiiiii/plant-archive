import { useTranslation } from 'react-i18next'
import type { CareLog, Space } from '../domain/types'
import { isPotWeight, isSoilCondition } from '../domain/careOptions'
import { spacePathNames } from '../domain/plantQueries'

/**
 * Care History（§6 Phase 2）：完整 datetime 倒序。
 * 非 admin table：日期小标签 + 类型 serif 标题 + 摘要行，archive 风格。
 */

function formatDateTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function spaceName(id: string | null, spacesById: ReadonlyMap<string, Space>): string {
  if (!id) return '—'
  const path = spacePathNames(id, spacesById)
  return path.length > 0 ? path.join(' / ') : '—'
}

/** 一行摘要：从专属 details 提取最有信息量的片段 */
function summarize(
  log: CareLog,
  t: (k: string) => string,
  spacesById: ReadonlyMap<string, Space>,
): string {
  const parts: string[] = []
  switch (log.type) {
    case 'watering': {
      const w = log.watering
      if (w) {
        if (w.soilConditionBefore)
          parts.push(
            `${t('care.field.soilConditionBefore')} ${isSoilCondition(w.soilConditionBefore) ? t(`care.soil.${w.soilConditionBefore}`) : w.soilConditionBefore}`,
          )
        if (w.potWeightFeeling)
          parts.push(
            `${t('care.field.potWeightFeeling')} ${isPotWeight(w.potWeightFeeling) ? t(`care.potWeight.${w.potWeightFeeling}`) : w.potWeightFeeling}`,
          )
        if (w.wateredThrough !== null)
          parts.push(w.wateredThrough ? t('care.wateredThrough') : t('care.notWateredThrough'))
        if (w.amountMl !== null) parts.push(`${w.amountMl} ml`)
        if (w.method) parts.push(w.method)
      }
      break
    }
    case 'fertilizing': {
      const f = log.fertilizing
      if (f) {
        if (f.productName) parts.push(f.productName)
        if (f.dilution) parts.push(f.dilution)
        if (f.method) parts.push(f.method)
      }
      break
    }
    case 'repotting': {
      const r = log.repotting
      if (r) {
        if (r.fromPotSize || r.toPotSize)
          parts.push(`${r.fromPotSize ?? '—'} → ${r.toPotSize ?? '—'}`)
        if (r.soilMix) parts.push(r.soilMix)
        if (r.rootCondition) parts.push(r.rootCondition)
      }
      break
    }
    case 'relocation': {
      const rel = log.relocation
      if (rel) {
        parts.push(`${spaceName(rel.fromSpaceId, spacesById)} → ${spaceName(rel.toSpaceId, spacesById)}`)
        if (rel.reason) parts.push(rel.reason)
      }
      break
    }
    default:
      if (log.otherDetails) parts.push(log.otherDetails)
  }
  if (log.notes) parts.push(log.notes)
  return parts.join(' · ')
}

export function CareHistoryView({
  logs,
  spacesById,
  loading,
  error,
  onEdit,
  onDelete,
}: {
  logs: CareLog[]
  spacesById: ReadonlyMap<string, Space>
  loading: boolean
  error: Error | null
  onEdit: (log: CareLog) => void
  onDelete: (log: CareLog) => void
}) {
  const { t } = useTranslation()

  if (loading) {
    return <p className="py-10 text-center text-sm text-stone-400">{t('common.loading')}</p>
  }
  if (error) {
    return <p className="py-10 text-center text-sm text-red-800">{t('common.loadError')}</p>
  }
  if (logs.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-stone-400">{t('care.history.empty')}</p>
    )
  }

  return (
    <div data-testid="care-history" className="divide-y divide-stone-100">
      {logs.map((log) => (
        <article key={log.id} className="py-5">
          <div className="flex items-baseline justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-[0.2em] text-stone-400">
                {formatDateTime(log.date)}
              </p>
              <h4
                data-testid="care-entry-type"
                className="mt-1 font-serif text-base text-stone-900"
              >
                {t(`care.type.${log.type}`)}
              </h4>
              {summarize(log, t, spacesById) !== '' && (
                <p className="mt-1 break-words text-sm leading-relaxed text-stone-600">
                  {summarize(log, t, spacesById)}
                </p>
              )}
            </div>
            <div className="flex shrink-0 gap-3 text-xs">
              <button
                type="button"
                onClick={() => onEdit(log)}
                className="text-stone-400 underline underline-offset-4 hover:text-stone-800"
              >
                {t('care.history.edit')}
              </button>
              <button
                type="button"
                onClick={() => onDelete(log)}
                className="text-stone-400 underline underline-offset-4 hover:text-red-800"
              >
                {t('care.history.delete')}
              </button>
            </div>
          </div>
        </article>
      ))}
    </div>
  )
}
