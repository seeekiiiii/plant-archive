import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { CareLog, CareLogType, Plant, Space } from '../domain/types'
import {
  COMMON_CARE_TYPES,
  MORE_CARE_TYPES,
  POT_WEIGHTS,
  SOIL_CONDITIONS,
} from '../domain/careOptions'
import { localInputToIso, isoToLocalInput } from '../domain/datetime'
import { nowIso } from '../domain/ids'
import { careLogService } from '../services/careLogService'
import { relocationService } from '../services/relocationService'
import { SpaceSelect } from './SpaceSelect'
import { PhotoPicker } from './PhotoPicker'
import { spacePathNames } from '../domain/plantQueries'

/**
 * CareLogForm — Log Care（§16–18 / Phase 2 #3–5）。
 *
 * - 类型选择分「常用 / 更多」，不平铺 11 个按钮
 * - Watering 优先呈现基质状态 / 盆重 / 是否浇透；amountMl 退居次要
 * - Relocation 走 relocationService，与 currentSpaceId 同事务
 * - 编辑模式：type 与 plantId 锁定；保留 id / createdAt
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

export function CareLogForm({
  plant,
  spaces,
  spacesById,
  /** 编辑模式传入既有记录；创建模式传 undefined */
  initial,
  /** 创建模式默认选中类型（不传则停在类型选择） */
  defaultType,
  onSaved,
  onCancel,
}: {
  plant: Plant
  spaces: Space[]
  spacesById: ReadonlyMap<string, Space>
  initial?: CareLog
  defaultType?: CareLogType
  onSaved: () => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const isEdit = initial !== undefined

  const [type, setType] = useState<CareLogType>(initial?.type ?? defaultType ?? 'watering')
  const [picked, setPicked] = useState<boolean>(isEdit || defaultType !== undefined)
  const [showMore, setShowMore] = useState(false)
  const [dateLocal, setDateLocal] = useState(
    isoToLocalInput(initial?.date ?? nowIso()),
  )
  const [notes, setNotes] = useState(initial?.notes ?? '')

  // Watering details（§18：基质 / 盆重 / 是否浇透优先）
  const w = initial?.watering
  const [amountMl, setAmountMl] = useState(w?.amountMl !== null && w?.amountMl !== undefined ? String(w.amountMl) : '')
  const [method, setMethod] = useState(w?.method ?? '')
  const [soilConditionBefore, setSoilConditionBefore] = useState(w?.soilConditionBefore ?? '')
  const [potWeightFeeling, setPotWeightFeeling] = useState(w?.potWeightFeeling ?? '')
  const [wateredThrough, setWateredThrough] = useState<string>(
    w?.wateredThrough === null || w?.wateredThrough === undefined ? '' : w.wateredThrough ? 'yes' : 'no',
  )
  const [drainageObserved, setDrainageObserved] = useState(w?.drainageObserved ?? '')

  // Fertilizing details
  const f = initial?.fertilizing
  const [productName, setProductName] = useState(f?.productName ?? '')
  const [dilution, setDilution] = useState(f?.dilution ?? '')
  const [fertMethod, setFertMethod] = useState(f?.method ?? '')

  // Repotting details（Phase 4 §6：rootPhotoIds 正式启用）
  const r = initial?.repotting
  const [fromPotSize, setFromPotSize] = useState(r?.fromPotSize ?? '')
  const [toPotSize, setToPotSize] = useState(r?.toPotSize ?? '')
  const [soilMix, setSoilMix] = useState(r?.soilMix ?? '')
  const [rootCondition, setRootCondition] = useState(r?.rootCondition ?? '')
  const [rootPhotoIds, setRootPhotoIds] = useState<string[]>(
    initial?.repotting?.rootPhotoIds ?? [],
  )

  // Phase 4 §6：养护附图（所有类型通用）
  const [photoIds, setPhotoIds] = useState<string[]>(initial?.photoIds ?? [])

  // Relocation details
  const [toSpaceId, setToSpaceId] = useState<string | null>(
    initial?.relocation?.toSpaceId ?? null,
  )
  const [reason, setReason] = useState(initial?.relocation?.reason ?? '')

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fromSpacePath = useMemo(
    () =>
      spacePathNames(
        initial?.relocation?.fromSpaceId ?? plant.currentSpaceId,
        spacesById,
      ),
    [initial, plant.currentSpaceId, spacesById],
  )

  async function handleSave() {
    setSaving(true)
    setError(null)
    try {
      const date = localInputToIso(dateLocal)

      if (type === 'relocation') {
        if (!toSpaceId) throw new DomainValidationError('care.relocationTargetRequired')
        if (isEdit && initial) {
          await relocationService.updateRelocation(initial.id, {
            toSpaceId,
            reason: reason.trim() === '' ? null : reason,
            notes: notes.trim() === '' ? null : notes,
            date,
            photoIds,
          })
        } else {
          await relocationService.relocatePlant({
            plantId: plant.id,
            toSpaceId,
            reason: reason.trim() === '' ? null : reason,
            date,
            photoIds,
          })
        }
      } else {
        const watering =
          type === 'watering'
            ? {
                amountMl: amountMl.trim() === '' ? null : Number(amountMl),
                method: method.trim() === '' ? null : method,
                soilConditionBefore: soilConditionBefore || null,
                potWeightFeeling: potWeightFeeling || null,
                wateredThrough:
                  wateredThrough === '' ? null : wateredThrough === 'yes',
                drainageObserved: drainageObserved.trim() === '' ? null : drainageObserved,
              }
            : null
        const fertilizing =
          type === 'fertilizing'
            ? {
                productName: productName.trim() === '' ? null : productName,
                dilution: dilution.trim() === '' ? null : dilution,
                method: fertMethod.trim() === '' ? null : fertMethod,
              }
            : null
        const repotting =
          type === 'repotting'
            ? {
                fromPotSize: fromPotSize.trim() === '' ? null : fromPotSize,
                toPotSize: toPotSize.trim() === '' ? null : toPotSize,
                soilMix: soilMix.trim() === '' ? null : soilMix,
                rootCondition: rootCondition.trim() === '' ? null : rootCondition,
                rootPhotoIds,
              }
            : null

        if (isEdit && initial) {
          await careLogService.updateCareLog(initial.id, {
            date,
            notes: notes.trim() === '' ? null : notes,
            watering,
            fertilizing,
            repotting,
            photoIds,
          })
        } else {
          await careLogService.createCareLog(plant.id, {
            type,
            date,
            notes: notes.trim() === '' ? null : notes,
            watering,
            fertilizing,
            repotting,
            photoIds,
          })
        }
      }
      onSaved()
    } catch (err) {
      // 保存失败：表单状态原样保留，用户可重试
      setError(
        err instanceof DomainValidationError
          ? t(err.message)
          : t('care.saveFailed'),
      )
      console.error('[plant-archive] save care log failed:', err)
      setSaving(false)
    }
  }

  // ---------- 类型选择（仅创建模式且未选定） ----------
  if (!picked) {
    return (
      <div className="space-y-6">
        <p className="text-xs uppercase tracking-[0.15em] text-stone-400">
          {t('care.typeGroup.common')}
        </p>
        <TypePills
          types={COMMON_CARE_TYPES}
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
          {t('care.moreTypes')}
        </button>
        {showMore && (
          <div className="space-y-4">
            <p className="text-xs uppercase tracking-[0.15em] text-stone-400">
              {t('care.typeGroup.more')}
            </p>
            <TypePills
              types={MORE_CARE_TYPES}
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

  // ---------- 表单 ----------
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-2 rounded-full border border-stone-300 px-3 py-1 text-xs text-stone-600">
          {t(`care.type.${type}`)}
        </span>
        {!isEdit && (
          <button
            type="button"
            onClick={() => setPicked(false)}
            className="text-xs text-stone-400 underline underline-offset-4 hover:text-stone-700"
          >
            {t('care.changeType')}
          </button>
        )}
        {isEdit && <span className="text-xs text-stone-400">{t('care.typeLocked')}</span>}
      </div>

      {type === 'relocation' && (
        <div className="space-y-4">
          <Field label={t('care.field.fromSpace')}>
            <p className="rounded-md border border-dashed border-stone-200 bg-stone-100 px-3 py-2 text-sm text-stone-600">
              {fromSpacePath.length > 0 ? fromSpacePath.join(' / ') : t('plant.spaceUnassigned')}
            </p>
          </Field>
          <Field label={t('care.field.toSpace')} htmlFor="care-to-space">
            <SpaceSelect
              id="care-to-space"
              spaces={spaces}
              spacesById={spacesById}
              value={toSpaceId}
              onChange={setToSpaceId}
            />
          </Field>
          <Field label={t('care.field.reason')} htmlFor="care-reason">
            <input
              id="care-reason"
              className={inputCls}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t('care.field.reasonPlaceholder')}
            />
          </Field>
          <p className="rounded-md border border-stone-200 bg-stone-100 px-3 py-2 text-xs leading-relaxed text-stone-500">
            {t('care.relocationHint')}
          </p>
        </div>
      )}

      {type === 'watering' && (
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-stone-400">
            {t('care.waterDetailsHint')}
          </p>
          <Field label={t('care.field.soilConditionBefore')} htmlFor="care-soil">
            <select
              id="care-soil"
              className={inputCls}
              value={soilConditionBefore}
              onChange={(e) => setSoilConditionBefore(e.target.value)}
            >
              <option value="">{t('common.unspecified')}</option>
              {SOIL_CONDITIONS.map((v) => (
                <option key={v} value={v}>
                  {t(`care.soil.${v}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('care.field.potWeightFeeling')} htmlFor="care-pot-weight">
            <select
              id="care-pot-weight"
              className={inputCls}
              value={potWeightFeeling}
              onChange={(e) => setPotWeightFeeling(e.target.value)}
            >
              <option value="">{t('common.unspecified')}</option>
              {POT_WEIGHTS.map((v) => (
                <option key={v} value={v}>
                  {t(`care.potWeight.${v}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('care.field.wateredThrough')} htmlFor="care-through">
            <select
              id="care-through"
              className={inputCls}
              value={wateredThrough}
              onChange={(e) => setWateredThrough(e.target.value)}
            >
              <option value="">{t('common.unspecified')}</option>
              <option value="yes">{t('care.wateredThrough')}</option>
              <option value="no">{t('care.notWateredThrough')}</option>
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label={t('care.field.amountMl')} htmlFor="care-amount">
              <input
                id="care-amount"
                className={inputCls}
                inputMode="numeric"
                value={amountMl}
                onChange={(e) => setAmountMl(e.target.value)}
              />
            </Field>
            <Field label={t('care.field.method')} htmlFor="care-method">
              <input
                id="care-method"
                className={inputCls}
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                placeholder={t('care.field.methodPlaceholder')}
              />
            </Field>
          </div>
          <Field label={t('care.field.drainageObserved')} htmlFor="care-drainage">
            <input
              id="care-drainage"
              className={inputCls}
              value={drainageObserved}
              onChange={(e) => setDrainageObserved(e.target.value)}
            />
          </Field>
        </div>
      )}

      {type === 'fertilizing' && (
        <div className="space-y-4">
          <Field label={t('care.field.productName')} htmlFor="care-product">
            <input
              id="care-product"
              className={inputCls}
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
            />
          </Field>
          <Field label={t('care.field.dilution')} htmlFor="care-dilution">
            <input
              id="care-dilution"
              className={inputCls}
              value={dilution}
              onChange={(e) => setDilution(e.target.value)}
              placeholder={t('care.field.dilutionPlaceholder')}
            />
          </Field>
          <Field label={t('care.field.method')} htmlFor="care-fert-method">
            <input
              id="care-fert-method"
              className={inputCls}
              value={fertMethod}
              onChange={(e) => setFertMethod(e.target.value)}
            />
          </Field>
        </div>
      )}

      {type === 'repotting' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label={t('care.field.fromPotSize')} htmlFor="care-from-pot">
              <input
                id="care-from-pot"
                className={inputCls}
                value={fromPotSize}
                onChange={(e) => setFromPotSize(e.target.value)}
              />
            </Field>
            <Field label={t('care.field.toPotSize')} htmlFor="care-to-pot">
              <input
                id="care-to-pot"
                className={inputCls}
                value={toPotSize}
                onChange={(e) => setToPotSize(e.target.value)}
              />
            </Field>
          </div>
          <Field label={t('care.field.soilMix')} htmlFor="care-soil-mix">
            <input
              id="care-soil-mix"
              className={inputCls}
              value={soilMix}
              onChange={(e) => setSoilMix(e.target.value)}
            />
          </Field>
          <Field label={t('care.field.rootCondition')} htmlFor="care-root">
            <input
              id="care-root"
              className={inputCls}
              value={rootCondition}
              onChange={(e) => setRootCondition(e.target.value)}
            />
          </Field>
          <Field label={t('care.field.rootPhotos')} hint={t('care.rootPhotosHint')}>
            <PhotoPicker
              plantId={plant.id}
              value={rootPhotoIds}
              onChange={setRootPhotoIds}
              testId="care-root-photo-picker"
            />
          </Field>
        </div>
      )}

      <Field label={t('care.field.dateTime')} htmlFor="care-date">
        <input
          id="care-date"
          type="datetime-local"
          className={inputCls}
          value={dateLocal}
          onChange={(e) => setDateLocal(e.target.value)}
        />
      </Field>

      <Field label={t('care.field.notes')} htmlFor="care-notes">
        <textarea
          id="care-notes"
          className={`${inputCls} min-h-20 resize-y`}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </Field>

      <Field label={t('care.field.photos')}>
        <PhotoPicker
          plantId={plant.id}
          value={photoIds}
          onChange={setPhotoIds}
          testId="care-photo-picker"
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
          {saving ? t('common.working') : t('care.submit')}
        </button>
      </div>
    </div>
  )
}

function TypePills({
  types,
  onPick,
}: {
  types: CareLogType[]
  onPick: (t: CareLogType) => void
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
          {t(`care.type.${ty}`)}
        </button>
      ))}
    </div>
  )
}

/** 表单内校验错误：message 为 i18n key */
class DomainValidationError extends Error {}
