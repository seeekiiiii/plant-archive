import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Observation, ObservationType, Plant } from '../domain/types'
import {
  CONFIDENCES,
  GROWTH_OBSERVATION_TYPES,
  isIssueCapable,
  OTHER_OBSERVATION_TYPES,
  PROBLEM_OBSERVATION_TYPES,
  PROGRESSES,
  RECOVERY_OBSERVATION_TYPES,
  SEVERITIES,
} from '../domain/observationOptions'
import { isoToLocalInput, localInputToIso } from '../domain/datetime'
import { nowIso } from '../domain/ids'
import { observationService } from '../services/observationService'
import { PhotoPicker } from './PhotoPicker'

/**
 * ObservationForm（Phase 3）——四种模式：
 * - create：Quick Observation 最简路径（选类型 → 填可选字段 → Save）
 * - edit：允许 date/severity/progress/description/hypothesis/actionTaken/followUpDate/result/learning
 * - followUp：自动继承 plantId/issueId/followUpToObservationId/type，主要补 progress/severity/描述等
 * - resolve：新增 recovery + recovered + resolved，可填 result + learning（我学到了什么）
 *
 * 类型选择分组呈现（生长 / 变化与问题 / 恢复 / 其他），不一次平铺。
 */

const inputCls =
  'w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-stone-500 focus:outline-none'
const labelCls = 'mb-1 block text-xs tracking-wide text-stone-500'

function Field({
  label,
  htmlFor,
  children,
  hint,
}: {
  label: string
  htmlFor?: string
  children: React.ReactNode
  hint?: string
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className={labelCls}>
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-stone-400">{hint}</p>}
    </div>
  )
}

export interface FollowUpContext {
  plantId: string
  issueId: string
  followUpToObservationId: string
  type: ObservationType
}

export interface ResolveContext {
  plantId: string
  issueId: string
}

export function ObservationForm({
  plant,
  initial,
  followUpContext,
  resolveContext,
  onSaved,
  onCancel,
}: {
  plant: Plant
  /** 编辑模式 */
  initial?: Observation
  followUpContext?: FollowUpContext
  resolveContext?: ResolveContext
  onSaved: (observationId: string) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const isEdit = initial !== undefined
  const isFollowUp = followUpContext !== undefined
  const isResolve = resolveContext !== undefined

  // ---------- 创建模式：类型选择（分组，不平铺） ----------
  const [picked, setPicked] = useState<boolean>(
    isEdit || isFollowUp || isResolve,
  )
  const [showMore, setShowMore] = useState(false)
  const [type, setType] = useState<ObservationType>(
    initial?.type ??
      followUpContext?.type ??
      (resolveContext ? 'recovery' : 'new_leaf'),
  )
  const [trackAsIssue, setTrackAsIssue] = useState(false)

  // ---------- 通用字段 ----------
  const [dateLocal, setDateLocal] = useState(
    isoToLocalInput(initial?.date ?? nowIso()),
  )
  const [severity, setSeverity] = useState(initial?.severity ?? '')
  const [progress, setProgress] = useState(
    initial?.progress ?? (isResolve ? 'recovered' : ''),
  )
  const [description, setDescription] = useState(initial?.description ?? '')
  const [hypothesis, setHypothesis] = useState(initial?.hypothesis ?? '')
  const [actionTaken, setActionTaken] = useState(initial?.actionTaken ?? '')
  const [followUpDate, setFollowUpDate] = useState(initial?.followUpDate ?? '')
  const [result, setResult] = useState(initial?.result ?? '')
  const [conclusion, setConclusion] = useState(initial?.learning?.conclusion ?? '')
  const [confidence, setConfidence] = useState(initial?.learning?.confidence ?? '')

  // Phase 4 §5：观察附图（创建 / 编辑 / Follow-up / Resolve 均可附图）
  const [photoIds, setPhotoIds] = useState<string[]>(initial?.photoIds ?? [])

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canTrack = !isEdit && !isFollowUp && isIssueCapable(type)

  function buildLearning(): Observation['learning'] {
    const c = conclusion.trim()
    if (!c && !confidence) return null
    return {
      conclusion: c,
      confidence: (confidence as 'low' | 'medium' | 'high') || 'low',
    }
  }

  async function handleSave() {
    setSaving(true)
    setError(null)
    try {
      const date = localInputToIso(dateLocal)

      if (isEdit && initial) {
        await observationService.updateObservation(initial.id, {
          date,
          severity: severity === '' ? null : (severity as Observation['severity']),
          progress: progress === '' ? null : (progress as Observation['progress']),
          description: description.trim() === '' ? null : description,
          hypothesis: hypothesis.trim() === '' ? null : hypothesis,
          actionTaken: actionTaken.trim() === '' ? null : actionTaken,
          followUpDate: followUpDate === '' ? null : followUpDate,
          result: result.trim() === '' ? null : result,
          learning: buildLearning(),
          photoIds,
        })
        onSaved(initial.id)
      } else if (isFollowUp && followUpContext) {
        const id = await observationService.createFollowUp({
          plantId: followUpContext.plantId,
          issueId: followUpContext.issueId,
          followUpToObservationId: followUpContext.followUpToObservationId,
          date,
          severity: severity === '' ? null : (severity as Observation['severity']),
          progress: progress === '' ? null : (progress as Observation['progress']),
          description: description.trim() === '' ? null : description,
          hypothesis: hypothesis.trim() === '' ? null : hypothesis,
          actionTaken: actionTaken.trim() === '' ? null : actionTaken,
          followUpDate: followUpDate === '' ? null : followUpDate,
          photoIds,
        })
        onSaved(id)
      } else if (isResolve && resolveContext) {
        const id = await observationService.resolveIssue(
          resolveContext.plantId,
          resolveContext.issueId,
          {
            date,
            result: result.trim() === '' ? null : result,
            learning: buildLearning(),
            photoIds,
          },
        )
        onSaved(id)
      } else {
        // create（含 track 开关）
        const id = await observationService.createObservation(
          plant.id,
          {
            type,
            date,
            severity: severity === '' ? null : (severity as Observation['severity']),
            progress: progress === '' ? null : (progress as Observation['progress']),
            description: description.trim() === '' ? null : description,
            photoIds,
          },
          { trackAsIssue },
        )
        onSaved(id)
      }
    } catch (err) {
      // 保存失败：表单状态原样保留，用户可重试
      setError(t('observation.saveFailed'))
      console.error('[plant-archive] save observation failed:', err)
      setSaving(false)
    }
  }

  // ---------- 类型选择（仅创建模式） ----------
  if (!picked) {
    return (
      <div className="space-y-6">
        <p className="text-xs uppercase tracking-[0.15em] text-stone-400">
          {t('observation.typeGroup.growth')}
        </p>
        <TypePills
          types={GROWTH_OBSERVATION_TYPES}
          onPick={(ty) => {
            setType(ty)
            setPicked(true)
          }}
        />
        <p className="text-xs uppercase tracking-[0.15em] text-stone-400">
          {t('observation.typeGroup.problems')}
        </p>
        <TypePills
          types={PROBLEM_OBSERVATION_TYPES}
          onPick={(ty) => {
            setType(ty)
            setPicked(true)
          }}
        />
        <button
          type="button"
          onClick={() => setShowMore((v) => !v)}
          className="text-xs text-stone-400 underline underline-offset-4 hover:text-stone-700"
        >
          {t('observation.moreTypes')}
        </button>
        {showMore && (
          <div className="space-y-4">
            <p className="text-xs uppercase tracking-[0.15em] text-stone-400">
              {t('observation.typeGroup.recovery')}
            </p>
            <TypePills
              types={RECOVERY_OBSERVATION_TYPES}
              onPick={(ty) => {
                setType(ty)
                setPicked(true)
              }}
            />
            <p className="text-xs uppercase tracking-[0.15em] text-stone-400">
              {t('observation.typeGroup.other')}
            </p>
            <TypePills
              types={OTHER_OBSERVATION_TYPES}
              onPick={(ty) => {
                setType(ty)
                setPicked(true)
              }}
            />
          </div>
        )}
      </div>
    )
  }

  const showTrack = canTrack
  const showAdvanced = isEdit || isFollowUp
  const showResolveFields = isResolve

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-2 rounded-full border border-stone-300 px-3 py-1 text-xs text-stone-600">
          {t(`observation.type.${type}`)}
        </span>
        {!isEdit && !isFollowUp && !isResolve && (
          <button
            type="button"
            onClick={() => setPicked(false)}
            className="text-xs text-stone-400 underline underline-offset-4 hover:text-stone-700"
          >
            {t('observation.changeType')}
          </button>
        )}
        {isEdit && <span className="text-xs text-stone-400">{t('observation.typeLocked')}</span>}
        {isResolve && <span className="text-xs text-stone-400">{t('observation.resolveLocked')}</span>}
      </div>

      <Field label={t('observation.field.dateTime')} htmlFor="obs-date">
        <input
          id="obs-date"
          type="datetime-local"
          className={inputCls}
          value={dateLocal}
          onChange={(e) => setDateLocal(e.target.value)}
        />
      </Field>

      <div className="grid grid-cols-2 gap-4">
        <Field label={t('observation.field.severity')} htmlFor="obs-severity">
          <select
            id="obs-severity"
            className={inputCls}
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
            disabled={isResolve}
          >
            <option value="">{t('common.unspecified')}</option>
            {SEVERITIES.map((v) => (
              <option key={v} value={v}>
                {t(`observation.severity.${v}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('observation.field.progress')} htmlFor="obs-progress">
          <select
            id="obs-progress"
            className={inputCls}
            value={progress}
            onChange={(e) => setProgress(e.target.value)}
            disabled={isResolve}
          >
            <option value="">{t('common.unspecified')}</option>
            {PROGRESSES.map((v) => (
              <option key={v} value={v}>
                {t(`observation.progress.${v}`)}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Field label={t('observation.field.description')} htmlFor="obs-description">
        <textarea
          id="obs-description"
          className={`${inputCls} min-h-20 resize-y`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>

      {showTrack && (
        <label className="flex cursor-pointer items-start gap-3 rounded-md border border-stone-200 bg-stone-100/70 px-4 py-3">
          <input
            type="checkbox"
            checked={trackAsIssue}
            onChange={(e) => setTrackAsIssue(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            <span className="block text-sm text-stone-800">
              {t('observation.trackIssue')}
            </span>
            <span className="block text-xs text-stone-500">
              {t('observation.trackIssueHint')}
            </span>
          </span>
        </label>
      )}

      {showAdvanced && (
        <>
          <Field label={t('observation.field.hypothesis')} htmlFor="obs-hypothesis">
            <input
              id="obs-hypothesis"
              className={inputCls}
              value={hypothesis}
              onChange={(e) => setHypothesis(e.target.value)}
              placeholder={t('observation.hypothesisPlaceholder')}
            />
          </Field>
          <Field label={t('observation.field.actionTaken')} htmlFor="obs-action">
            <input
              id="obs-action"
              className={inputCls}
              value={actionTaken}
              onChange={(e) => setActionTaken(e.target.value)}
              placeholder={t('observation.actionPlaceholder')}
            />
          </Field>
          <Field label={t('observation.field.followUpDate')} htmlFor="obs-followup-date">
            <input
              id="obs-followup-date"
              type="date"
              className={inputCls}
              value={followUpDate}
              onChange={(e) => setFollowUpDate(e.target.value)}
            />
          </Field>
          <p className="text-xs text-stone-400">{t('observation.followUpDateHint')}</p>
        </>
      )}

      {(isEdit || showResolveFields) && (
        <Field label={t('observation.field.result')} htmlFor="obs-result">
          <textarea
            id="obs-result"
            className={`${inputCls} min-h-16 resize-y`}
            value={result}
            onChange={(e) => setResult(e.target.value)}
          />
        </Field>
      )}

      {(isEdit || showResolveFields) && (
        <div className="space-y-4 rounded-md border border-stone-200 bg-stone-100/50 px-4 py-4">
          <p className="text-xs uppercase tracking-[0.15em] text-stone-400">
            {t('observation.learningTitle')}
          </p>
          <Field label={t('observation.field.conclusion')} htmlFor="obs-conclusion">
            <textarea
              id="obs-conclusion"
              className={`${inputCls} min-h-16 resize-y`}
              value={conclusion}
              onChange={(e) => setConclusion(e.target.value)}
              placeholder={t('observation.conclusionPlaceholder')}
            />
          </Field>
          <Field label={t('observation.field.confidence')} htmlFor="obs-confidence">
            <select
              id="obs-confidence"
              className={inputCls}
              value={confidence}
              onChange={(e) => setConfidence(e.target.value)}
            >
              <option value="">{t('common.unspecified')}</option>
              {CONFIDENCES.map((v) => (
                <option key={v} value={v}>
                  {t(`observation.confidence.${v}`)}
                </option>
              ))}
            </select>
          </Field>
        </div>
      )}

      <Field label={t('observation.field.photos')}>
        <PhotoPicker
          plantId={plant.id}
          value={photoIds}
          onChange={setPhotoIds}
          testId="obs-photo-picker"
        />
      </Field>

      {error && (
        <p className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-3 border-t border-stone-200 pt-4">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="rounded-full border border-stone-300 px-4 py-1.5 text-sm text-stone-600 hover:border-stone-500 hover:text-stone-800 disabled:opacity-50"
        >
          {t('common.cancel')}
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="rounded-full border border-stone-800 bg-stone-800 px-5 py-1.5 text-sm text-stone-50 hover:bg-stone-700 disabled:opacity-50"
        >
          {saving ? t('common.working') : t('observation.submit')}
        </button>
      </div>
    </div>
  )
}

function TypePills({
  types,
  onPick,
}: {
  types: ObservationType[]
  onPick: (ty: ObservationType) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap gap-2">
      {types.map((ty) => (
        <button
          key={ty}
          type="button"
          onClick={() => onPick(ty)}
          className="rounded-full border border-stone-300 bg-white px-4 py-1.5 text-sm text-stone-700 transition-colors hover:border-stone-700 hover:text-stone-900"
        >
          {t(`observation.type.${ty}`)}
        </button>
      ))}
    </div>
  )
}
