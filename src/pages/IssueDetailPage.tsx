import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { Observation } from '../domain/types'
import { displayName } from '../domain/display'
import { isProgress, isSeverity } from '../domain/observationOptions'
import { usePlant } from '../hooks/usePlant'
import { useIssue } from '../hooks/useIssue'
import { Sheet } from '../components/Sheet'
import { ObservationForm, type FollowUpContext, type ResolveContext } from '../components/ObservationForm'
import { formatDateTime } from '../components/ObservationHistoryView'

/**
 * Issue Detail（Phase 3 §8–11）：/plants/:plantId/issues/:issueId
 * - 展示聚合信息：类型 / 状态 / First Observed / Latest Update / Next check
 * - 假设 / 采取的行动 / Result / Learning（取时间链上最新的非空值）
 * - Follow-up History 按时间正序
 * - + Follow-up：自动继承 plantId / issueId / followUpToObservationId
 * - Resolve：新增 recovery + recovered + resolved，可填 result + learning
 */

function FieldRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-b border-stone-100 py-3 sm:flex-row sm:gap-6">
      <dt className="w-40 shrink-0 text-xs tracking-wide text-stone-400">{label}</dt>
      <dd className="text-sm text-stone-800">{value}</dd>
    </div>
  )
}

function latestOf<T>(observations: readonly Observation[], pick: (o: Observation) => T | null): T | null {
  for (let i = observations.length - 1; i >= 0; i -= 1) {
    const v = pick(observations[i])
    if (v !== null && v !== undefined && v !== '') return v
  }
  return null
}

export function IssueDetailPage() {
  const { t } = useTranslation()
  const { plantId, issueId } = useParams<{ plantId: string; issueId: string }>()
  const { plant, loading: plantLoading, notFound: plantNotFound } = usePlant(plantId)
  const {
    aggregate,
    observations,
    loading,
    notFound,
    error,
    reload,
  } = useIssue(plantId, issueId)

  const [followUpOpen, setFollowUpOpen] = useState(false)
  const [resolveOpen, setResolveOpen] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const resolved = aggregate?.status === 'resolved'

  const hypothesis = useMemo(
    () => latestOf(observations, (o) => o.hypothesis),
    [observations],
  )
  const actionsTaken = useMemo(
    () => latestOf(observations, (o) => o.actionTaken),
    [observations],
  )
  const result = useMemo(
    () => latestOf(observations, (o) => o.result),
    [observations],
  )
  const learning = useMemo(
    () => latestOf(observations, (o) => o.learning),
    [observations],
  )

  const followUpContext: FollowUpContext | null = useMemo(() => {
    if (!plantId || !issueId || observations.length === 0 || resolved) return null
    const latest = observations[observations.length - 1]
    return {
      plantId,
      issueId,
      followUpToObservationId: latest.id,
      type: aggregate?.type ?? latest.type,
    }
  }, [plantId, issueId, observations, resolved, aggregate])

  const resolveContext: ResolveContext | null = useMemo(() => {
    if (!plantId || !issueId || resolved) return null
    return { plantId, issueId }
  }, [plantId, issueId, resolved])

  if (plantLoading || loading) {
    return <p className="py-20 text-center text-sm text-stone-400">{t('common.loading')}</p>
  }
  if (error) {
    return (
      <div className="py-20 text-center">
        <p className="text-sm text-red-800">{t('common.loadError')}</p>
        <p className="mt-1 text-xs text-stone-400">{error.message}</p>
      </div>
    )
  }
  if (plantNotFound || !plant || notFound || !aggregate) {
    return (
      <div className="py-20 text-center">
        <p className="font-serif text-stone-600">{t('issue.notFound')}</p>
        {plantId && (
          <Link
            to={`/plants/${plantId}`}
            className="mt-4 inline-block text-sm text-stone-500 underline underline-offset-4 hover:text-stone-800"
          >
            {t('issue.backToPlant')}
          </Link>
        )}
      </div>
    )
  }

  return (
    <div>
      <header className="mb-8">
        <p className="text-[10px] uppercase tracking-[0.25em] text-stone-400">
          <Link to={`/plants/${plant.id}`} className="hover:text-stone-700">
            {displayName(plant)}
          </Link>
        </p>
        <h1
          data-testid="issue-title"
          className="mt-1 font-serif text-3xl text-stone-900"
        >
          {t(`observation.type.${aggregate.type}`)}
        </h1>
        <div className="mt-3 flex items-center gap-3">
          <span
            data-testid="issue-detail-status"
            className={`inline-flex items-center rounded-full border px-3 py-0.5 text-xs tracking-wide ${
              resolved
                ? 'border-stone-300 text-stone-400'
                : aggregate.status === 'monitoring'
                  ? 'border-dashed border-stone-400 text-stone-500'
                  : 'border-stone-700 bg-stone-700 text-stone-50'
            }`}
          >
            {t(`issue.status.${aggregate.status}`)}
          </span>
        </div>
      </header>

      <dl className="mb-8">
        <FieldRow label={t('issue.firstObserved')} value={formatDateTime(aggregate.firstObserved)} />
        <FieldRow label={t('issue.latestUpdate')} value={formatDateTime(aggregate.latestUpdate)} />
        <FieldRow
          label={t('issue.nextFollowUp')}
          value={
            aggregate.nextFollowUpDate ? (
              <>
                {t('issue.nextCheck')} {aggregate.nextFollowUpDate}
              </>
            ) : (
              '—'
            )
          }
        />
        {hypothesis && <FieldRow label={t('observation.field.hypothesis')} value={hypothesis} />}
        {actionsTaken && <FieldRow label={t('observation.field.actionTaken')} value={actionsTaken} />}
        {result && <FieldRow label={t('observation.field.result')} value={result} />}
        {learning && (
          <FieldRow
            label={t('observation.learningTitle')}
            value={
              <div className="space-y-1">
                <p>{learning.conclusion}</p>
                <p className="text-xs text-stone-400">
                  {t('observation.field.confidence')}{' '}
                  {t(`observation.confidence.${learning.confidence}`)}
                </p>
              </div>
            }
          />
        )}
      </dl>

      <div className="mb-8 flex gap-3">
        <button
          type="button"
          data-testid="issue-follow-up"
          onClick={() => {
            setActionError(null)
            setFollowUpOpen(true)
          }}
          disabled={!followUpContext}
          className="rounded-full border border-stone-800 bg-stone-800 px-5 py-1.5 text-sm text-stone-50 transition-colors hover:bg-stone-700 disabled:opacity-40"
        >
          {t('issue.followUpAction')}
        </button>
        <button
          type="button"
          data-testid="issue-resolve"
          onClick={() => {
            setActionError(null)
            setResolveOpen(true)
          }}
          disabled={!resolveContext}
          className="rounded-full border border-stone-400 bg-stone-50 px-5 py-1.5 text-sm text-stone-700 transition-colors hover:border-stone-700 hover:text-stone-900 disabled:opacity-40"
        >
          {t('issue.resolveAction')}
        </button>
      </div>

      {actionError && (
        <p className="mb-6 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {actionError}
        </p>
      )}

      <section>
        <h3 className="mb-3 text-xs font-medium uppercase tracking-[0.15em] text-stone-400">
          {t('issue.followUpHistory')}
        </h3>
        <div data-testid="issue-history" className="divide-y divide-stone-100">
          {observations.map((o) => (
            <article key={o.id} className="py-4">
              <div className="flex items-baseline justify-between gap-4">
                <p className="text-[10px] uppercase tracking-[0.2em] text-stone-400">
                  {formatDateTime(o.date)}
                </p>
                <span className="text-xs text-stone-400">
                  {t(`observation.type.${o.type}`)}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {o.severity && (
                  <span className="rounded-full border border-stone-200 px-2 py-0.5 text-[10px] text-stone-500">
                    {t('observation.field.severity')}{' '}
                    {isSeverity(o.severity) ? t(`observation.severity.${o.severity}`) : o.severity}
                  </span>
                )}
                {o.progress && (
                  <span className="rounded-full border border-stone-200 px-2 py-0.5 text-[10px] text-stone-500">
                    {t('observation.field.progress')}{' '}
                    {isProgress(o.progress) ? t(`observation.progress.${o.progress}`) : o.progress}
                  </span>
                )}
                {o.status && (
                  <span className="rounded-full border border-stone-300 px-2 py-0.5 text-[10px] text-stone-400">
                    {t(`issue.status.${o.status}`)}
                  </span>
                )}
              </div>
              {o.description && (
                <p className="mt-2 break-words text-sm leading-relaxed text-stone-600">
                  {o.description}
                </p>
              )}
              {o.result && (
                <p className="mt-1 text-xs leading-relaxed text-stone-500">
                  <span className="text-stone-400">{t('observation.field.result')}: </span>
                  {o.result}
                </p>
              )}
              {o.learning && (
                <p className="mt-1 text-xs leading-relaxed text-stone-500">
                  <span className="text-stone-400">{t('observation.learningTitle')}: </span>
                  {o.learning.conclusion}
                  {` · ${t(`observation.confidence.${o.learning.confidence}`)}`}
                </p>
              )}
            </article>
          ))}
        </div>
      </section>

      <Sheet
        open={followUpOpen}
        title={t('issue.followUpFormTitle')}
        onClose={() => setFollowUpOpen(false)}
      >
        {followUpContext && (
          <ObservationForm
            plant={plant}
            followUpContext={followUpContext}
            onSaved={() => {
              setFollowUpOpen(false)
              reload()
            }}
            onCancel={() => setFollowUpOpen(false)}
          />
        )}
      </Sheet>

      <Sheet
        open={resolveOpen}
        title={t('issue.resolveFormTitle')}
        onClose={() => setResolveOpen(false)}
      >
        {resolveContext && (
          <ObservationForm
            plant={plant}
            resolveContext={resolveContext}
            onSaved={() => {
              setResolveOpen(false)
              reload()
            }}
            onCancel={() => setResolveOpen(false)}
          />
        )}
      </Sheet>
    </div>
  )
}
