import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { IssueAggregate } from '../domain/issueQueries'
import { formatDateTime } from './ObservationHistoryView'

/**
 * Active Issues（Phase 3 §7）：只展示 status !== resolved 的 issue 聚合。
 * 每项至少：issue 类型 / 当前 status / first observed / latest update / next follow-up。
 */

function StatusBadge({ status }: { status: IssueAggregate['status'] }) {
  const { t } = useTranslation()
  const monitoring = status === 'monitoring'
  return (
    <span
      data-testid="issue-status-badge"
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] tracking-wide ${
        monitoring
          ? 'border-dashed border-stone-400 text-stone-500'
          : 'border-stone-700 bg-stone-700 text-stone-50'
      }`}
    >
      {t(`issue.status.${status}`)}
    </span>
  )
}

export function ActiveIssuesView({
  issues,
  plantId,
  loading,
  error,
}: {
  issues: IssueAggregate[]
  plantId: string
  loading: boolean
  error: Error | null
}) {
  const { t } = useTranslation()

  if (loading) {
    return <p className="py-10 text-center text-sm text-stone-400">{t('common.loading')}</p>
  }
  if (error) {
    return <p className="py-10 text-center text-sm text-red-800">{t('common.loadError')}</p>
  }
  if (issues.length === 0) {
    return (
      <p data-testid="active-issues-empty" className="py-10 text-center text-sm text-stone-400">
        {t('issue.active.empty')}
      </p>
    )
  }

  return (
    <div data-testid="active-issues" className="divide-y divide-stone-100">
      {issues.map((issue) => (
        <Link
          key={issue.issueId}
          to={`/plants/${plantId}/issues/${issue.issueId}`}
          className="block py-5 transition-colors hover:bg-stone-50"
        >
          <div className="flex items-center justify-between gap-4">
            <h4
              data-testid="active-issue-type"
              className="font-serif text-base text-stone-900"
            >
              {t(`observation.type.${issue.type}`)}
            </h4>
            <StatusBadge status={issue.status} />
          </div>
          <dl className="mt-3 grid gap-x-8 gap-y-1 text-xs text-stone-500 sm:grid-cols-3">
            <div>
              <dt className="text-stone-400">{t('issue.firstObserved')}</dt>
              <dd className="mt-0.5 text-stone-700">{formatDateTime(issue.firstObserved)}</dd>
            </div>
            <div>
              <dt className="text-stone-400">{t('issue.latestUpdate')}</dt>
              <dd className="mt-0.5 text-stone-700">{formatDateTime(issue.latestUpdate)}</dd>
            </div>
            <div>
              <dt className="text-stone-400">{t('issue.nextFollowUp')}</dt>
              <dd className="mt-0.5 text-stone-700">
                {issue.nextFollowUpDate ? issue.nextFollowUpDate : '—'}
              </dd>
            </div>
          </dl>
        </Link>
      ))}
    </div>
  )
}
