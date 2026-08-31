import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { IssueStatus, Observation } from '../domain/types'
import { isProgress, isSeverity } from '../domain/observationOptions'
import { currentIssueStatusByIssueId } from '../domain/issueQueries'

/**
 * Observation History（Phase 3 §12）：默认倒序。
 * 每行：类型 / datetime / description 摘要 / severity / progress /
 * 是否属于 Issue + Issue 当前状态（聚合）/ Edit / Delete。
 *
 * Phase 3 polish：Issue 徽标表达「当前聚合 Issue 状态」，而非该 Observation
 * 写入时的 status；若记录写入的 status 与当前状态不同，以「当时状态」明确标注。
 */

export function formatDateTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function IssueBadge({
  observation,
  currentStatus,
}: {
  observation: Observation
  currentStatus: IssueStatus
}) {
  const { t } = useTranslation()
  const resolved = currentStatus === 'resolved'
  const monitoring = currentStatus === 'monitoring'
  const recordedStatus = observation.status
  const differsFromCurrent = recordedStatus !== null && recordedStatus !== currentStatus
  return (
    <span data-testid="obs-issue-badges" className="inline-flex flex-wrap items-center gap-1.5">
      <span
        data-testid="obs-issue-badge"
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] tracking-wide ${
          resolved
            ? 'border-stone-300 text-stone-400'
            : monitoring
              ? 'border-dashed border-stone-400 text-stone-500'
              : 'border-stone-700 bg-stone-700 text-stone-50'
        }`}
      >
        {t('observation.inIssue')}
        <span>{t(`issue.status.${currentStatus}`)}</span>
      </span>
      {differsFromCurrent && (
        <span
          data-testid="obs-was-status"
          className="inline-flex items-center gap-1 rounded-full border border-stone-200 px-2 py-0.5 text-[10px] text-stone-400"
        >
          {t('observation.history.wasStatus')}
          {recordedStatus && <span>{t(`issue.status.${recordedStatus}`)}</span>}
        </span>
      )}
    </span>
  )
}

export function ObservationHistoryView({
  observations,
  loading,
  error,
  onEdit,
  onDelete,
}: {
  observations: Observation[]
  loading: boolean
  error: Error | null
  onEdit: (o: Observation) => void
  onDelete: (o: Observation) => void
}) {
  const { t } = useTranslation()
  const statusByIssue = useMemo(
    () => currentIssueStatusByIssueId(observations),
    [observations],
  )

  if (loading) {
    return <p className="py-10 text-center text-sm text-stone-400">{t('common.loading')}</p>
  }
  if (error) {
    return <p className="py-10 text-center text-sm text-red-800">{t('common.loadError')}</p>
  }
  if (observations.length === 0) {
    return (
      <p data-testid="observation-empty" className="py-10 text-center text-sm text-stone-400">
        {t('observation.history.empty')}
      </p>
    )
  }

  return (
    <div data-testid="observation-history" className="divide-y divide-stone-100">
      {observations.map((o) => (
        <article key={o.id} className="py-5">
          <div className="flex items-baseline justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-[0.2em] text-stone-400">
                {formatDateTime(o.date)}
              </p>
              <h4
                data-testid="observation-entry-type"
                className="mt-1 font-serif text-base text-stone-900"
              >
                {t(`observation.type.${o.type}`)}
              </h4>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {o.severity && (
                  <span
                    data-testid="observation-severity"
                    className="rounded-full border border-stone-200 px-2 py-0.5 text-[10px] text-stone-500"
                  >
                    {t('observation.field.severity')}{' '}
                    {isSeverity(o.severity) ? t(`observation.severity.${o.severity}`) : o.severity}
                  </span>
                )}
                {o.progress && (
                  <span
                    data-testid="observation-progress"
                    className="rounded-full border border-stone-200 px-2 py-0.5 text-[10px] text-stone-500"
                  >
                    {t('observation.field.progress')}{' '}
                    {isProgress(o.progress) ? t(`observation.progress.${o.progress}`) : o.progress}
                  </span>
                )}
                {o.issueId && statusByIssue.get(o.issueId) && (
                  <IssueBadge
                    observation={o}
                    currentStatus={statusByIssue.get(o.issueId)!}
                  />
                )}
              </div>
              {o.description && (
                <p className="mt-2 break-words text-sm leading-relaxed text-stone-600">
                  {o.description}
                </p>
              )}
            </div>
            <div className="flex shrink-0 gap-3 text-xs">
              <button
                type="button"
                onClick={() => onEdit(o)}
                className="text-stone-400 underline underline-offset-4 hover:text-stone-800"
              >
                {t('observation.history.edit')}
              </button>
              <button
                type="button"
                onClick={() => onDelete(o)}
                className="text-stone-400 underline underline-offset-4 hover:text-red-800"
              >
                {t('observation.history.delete')}
              </button>
            </div>
          </div>
        </article>
      ))}
    </div>
  )
}
