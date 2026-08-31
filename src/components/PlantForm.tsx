import { useState } from 'react'
import { Controller, useForm, type Path, type UseFormRegister } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useTranslation } from 'react-i18next'
import type { Space } from '../domain/types'
import type { PlantFormInput } from '../services/plantService'
import { SpaceSelect } from './SpaceSelect'

/**
 * Plant 表单（§11）：快速建档，不做成植物百科后台。
 * Basic Info / Acquisition / Pet Safety 默认展开；
 * Biology / Care Profile / Personal Notes 默认折叠。
 * Care Profile 各维度 Phase 1 表单未开放（保持 null 待查证），后续 Phase 补充。
 *
 * commonName 是唯一必填项；Space 只能从现有 Space tree 选择。
 */

const safetyStatusSchema = z.enum(['safe', 'unsafe', 'unknown'])
const toxicityLevelSchema = z.enum(['none', 'mild', 'moderate', 'severe', 'unknown'])

const formSchema = z.object({
  commonName: z.string().trim().min(1),
  nickname: z.string(),
  scientificName: z.string(),
  cultivar: z.string(),

  acquiredDate: z.string(),
  source: z.string(),
  purchasePrice: z.string(),
  purchaseCurrency: z.string(),
  conditionAtAcquisition: z.string(),

  estimatedAge: z.string(),
  lifeStage: z.string(),
  family: z.string(),
  genus: z.string(),
  originRegion: z.string(),

  description: z.string(),
  appearanceNotes: z.string(),
  growthForm: z.string(),
  matureSize: z.string(),

  petSafety: z.object({
    dogSafe: safetyStatusSchema,
    catSafe: safetyStatusSchema,
    toxicityLevel: toxicityLevelSchema,
    toxicParts: z.string(),
    notes: z.string(),
  }),

  currentSpaceId: z.string(),

  personalNotes: z.string(),
  whyIBoughtIt: z.string(),
  favoriteFeatures: z.string(),
})

type FormValues = z.infer<typeof formSchema>

const EMPTY_VALUES: FormValues = {
  commonName: '',
  nickname: '',
  scientificName: '',
  cultivar: '',
  acquiredDate: '',
  source: '',
  purchasePrice: '',
  purchaseCurrency: '',
  conditionAtAcquisition: '',
  estimatedAge: '',
  lifeStage: '',
  family: '',
  genus: '',
  originRegion: '',
  description: '',
  appearanceNotes: '',
  growthForm: '',
  matureSize: '',
  petSafety: {
    dogSafe: 'unknown',
    catSafe: 'unknown',
    toxicityLevel: 'unknown',
    toxicParts: '',
    notes: '',
  },
  currentSpaceId: '',
  personalNotes: '',
  whyIBoughtIt: '',
  favoriteFeatures: '',
}

function toFormValues(initial: PlantFormInput | null): FormValues {
  if (!initial) return EMPTY_VALUES
  return {
    commonName: initial.commonName,
    nickname: initial.nickname ?? '',
    scientificName: initial.scientificName ?? '',
    cultivar: initial.cultivar ?? '',
    acquiredDate: initial.acquiredDate ?? '',
    source: initial.source ?? '',
    purchasePrice:
      initial.purchasePrice === null || initial.purchasePrice === undefined
        ? ''
        : String(initial.purchasePrice),
    purchaseCurrency: initial.purchaseCurrency ?? '',
    conditionAtAcquisition: initial.conditionAtAcquisition ?? '',
    estimatedAge: initial.estimatedAge ?? '',
    lifeStage: initial.lifeStage ?? '',
    family: initial.family ?? '',
    genus: initial.genus ?? '',
    originRegion: initial.originRegion ?? '',
    description: initial.description ?? '',
    appearanceNotes: initial.appearanceNotes ?? '',
    growthForm: initial.growthForm ?? '',
    matureSize: initial.matureSize ?? '',
    petSafety: {
      dogSafe: initial.petSafety.dogSafe,
      catSafe: initial.petSafety.catSafe,
      toxicityLevel: initial.petSafety.toxicityLevel,
      toxicParts: initial.petSafety.toxicParts.join('、'),
      notes: initial.petSafety.notes ?? '',
    },
    currentSpaceId: initial.currentSpaceId ?? '',
    personalNotes: initial.personalNotes ?? '',
    whyIBoughtIt: initial.whyIBoughtIt ?? '',
    favoriteFeatures: initial.favoriteFeatures ?? '',
  }
}

function s(v: string): string | null {
  const t = v.trim()
  return t === '' ? null : t
}

function n(v: string): number | null {
  const t = v.trim()
  if (t === '') return null
  const num = Number(t)
  return Number.isFinite(num) ? num : null
}

function toInput(values: FormValues): PlantFormInput {
  return {
    commonName: values.commonName.trim(),
    nickname: s(values.nickname),
    scientificName: s(values.scientificName),
    cultivar: s(values.cultivar),
    acquiredDate: s(values.acquiredDate),
    source: s(values.source),
    purchasePrice: n(values.purchasePrice),
    purchaseCurrency: s(values.purchaseCurrency),
    conditionAtAcquisition: s(values.conditionAtAcquisition),
    estimatedAge: s(values.estimatedAge),
    lifeStage: (s(values.lifeStage) as PlantFormInput['lifeStage']) ?? null,
    family: s(values.family),
    genus: s(values.genus),
    originRegion: s(values.originRegion),
    description: s(values.description),
    appearanceNotes: s(values.appearanceNotes),
    growthForm: s(values.growthForm),
    matureSize: s(values.matureSize),
    petSafety: {
      dogSafe: values.petSafety.dogSafe,
      catSafe: values.petSafety.catSafe,
      toxicityLevel: values.petSafety.toxicityLevel,
      toxicParts: values.petSafety.toxicParts
        .split(/[,，、]/)
        .map((p) => p.trim())
        .filter((p) => p !== ''),
      notes: s(values.petSafety.notes),
    },
    currentSpaceId: s(values.currentSpaceId),
    personalNotes: s(values.personalNotes),
    whyIBoughtIt: s(values.whyIBoughtIt),
    favoriteFeatures: s(values.favoriteFeatures),
  }
}

// ---------- UI 小件 ----------

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string
  hint?: string
  error?: string
  children: React.ReactNode
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium tracking-wide text-stone-500">
        {label}
      </span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-stone-400">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-red-700">{error}</span>}
    </label>
  )
}

const inputCls =
  'w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-300 focus:border-stone-500 focus:outline-none'

function TextField(props: {
  label: string
  name: Path<FormValues>
  register: UseFormRegister<FormValues>
  error?: string
  type?: string
  placeholder?: string
}) {
  return (
    <Field label={props.label} error={props.error}>
      <input
        type={props.type ?? 'text'}
        {...props.register(props.name)}
        className={inputCls}
        placeholder={props.placeholder}
      />
    </Field>
  )
}

function SelectField(props: {
  label: string
  name: Path<FormValues>
  register: UseFormRegister<FormValues>
  options: { value: string; label: string }[]
  hint?: string
}) {
  return (
    <Field label={props.label} hint={props.hint}>
      <select {...props.register(props.name)} className={inputCls}>
        {props.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  )
}

function Section({
  title,
  defaultOpen,
  children,
}: {
  title: string
  defaultOpen: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className="rounded-lg border border-stone-200 bg-white">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between px-5 py-4 text-left"
        aria-expanded={open}
      >
        <span className="text-xs font-medium uppercase tracking-[0.15em] text-stone-500">
          {title}
        </span>
        <span className="text-stone-400">{open ? '−' : '+'}</span>
      </button>
      {open && <div className="border-t border-stone-100 px-5 py-5">{children}</div>}
    </section>
  )
}

// ---------- 主表单 ----------

export function PlantForm({
  initial,
  spaces,
  spacesById,
  submitLabel,
  onSubmit,
  onCancel,
  submitting,
  serverError,
}: {
  initial: PlantFormInput | null
  spaces: Space[]
  spacesById: ReadonlyMap<string, Space>
  submitLabel: string
  onSubmit: (input: PlantFormInput) => void
  onCancel: () => void
  submitting: boolean
  serverError: string | null
}) {
  const { t } = useTranslation()
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: toFormValues(initial),
  })

  const safetyOptions = [
    { value: 'unknown', label: t('plant.petSafety.unknown') },
    { value: 'safe', label: t('plant.petSafety.safe') },
    { value: 'unsafe', label: t('plant.petSafety.unsafe') },
  ]
  const toxicityOptions = [
    { value: 'unknown', label: t('plant.toxicity.unknown') },
    { value: 'none', label: t('plant.toxicity.none') },
    { value: 'mild', label: t('plant.toxicity.mild') },
    { value: 'moderate', label: t('plant.toxicity.moderate') },
    { value: 'severe', label: t('plant.toxicity.severe') },
  ]
  const lifeStageOptions = [
    { value: '', label: t('common.unspecified') },
    { value: 'seedling', label: t('plant.lifeStage.seedling') },
    { value: 'juvenile', label: t('plant.lifeStage.juvenile') },
    { value: 'mature', label: t('plant.lifeStage.mature') },
    { value: 'flowering', label: t('plant.lifeStage.flowering') },
    { value: 'dormant', label: t('plant.lifeStage.dormant') },
    { value: 'unknown', label: t('plant.lifeStage.unknown') },
  ]

  return (
    <form onSubmit={handleSubmit((v) => onSubmit(toInput(v)))} noValidate>
      <div className="space-y-4">
        <Section title={t('form.section.basicInfo')} defaultOpen>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label={`${t('plant.field.commonName')} *`}
              name="commonName"
              register={register}
              error={errors.commonName ? t('form.error.commonNameRequired') : undefined}
            />
            <TextField
              label={t('plant.field.nickname')}
              name="nickname"
              register={register}
              placeholder={t('form.hint.nicknameOptional')}
            />
            <TextField
              label={t('plant.field.scientificName')}
              name="scientificName"
              register={register}
              placeholder={t('form.hint.pendingResearch')}
            />
            <TextField
              label={t('plant.field.cultivar')}
              name="cultivar"
              register={register}
              placeholder={t('form.hint.pendingResearch')}
            />
            <div className="sm:col-span-2">
              <Controller
                control={control}
                name="currentSpaceId"
                render={({ field }) => (
                  <SpaceSelect
                    id="currentSpaceId"
                    spaces={spaces}
                    spacesById={spacesById}
                    value={field.value === '' ? null : field.value}
                    onChange={(v) => field.onChange(v ?? '')}
                  />
                )}
              />
              <p className="mt-1 text-xs text-stone-400">{t('form.hint.spaceFromTree')}</p>
            </div>
          </div>
        </Section>

        <Section title={t('form.section.acquisition')} defaultOpen>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label={t('plant.field.acquiredDate')}
              name="acquiredDate"
              type="date"
              register={register}
            />
            <TextField
              label={t('plant.field.source')}
              name="source"
              register={register}
              placeholder={t('form.hint.sourceExample')}
            />
            <TextField
              label={t('plant.field.purchasePrice')}
              name="purchasePrice"
              type="number"
              register={register}
            />
            <TextField
              label={t('plant.field.purchaseCurrency')}
              name="purchaseCurrency"
              register={register}
            />
            <div className="sm:col-span-2">
              <TextField
                label={t('plant.field.conditionAtAcquisition')}
                name="conditionAtAcquisition"
                register={register}
              />
            </div>
          </div>
        </Section>

        <Section title={t('form.section.petSafety')} defaultOpen>
          <p className="mb-4 text-xs leading-relaxed text-stone-400">
            {t('form.hint.petSafetyRule')}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label={t('plant.field.dogSafe')}
              name="petSafety.dogSafe"
              register={register}
              options={safetyOptions}
            />
            <SelectField
              label={t('plant.field.catSafe')}
              name="petSafety.catSafe"
              register={register}
              options={safetyOptions}
            />
            <SelectField
              label={t('plant.field.toxicityLevel')}
              name="petSafety.toxicityLevel"
              register={register}
              options={toxicityOptions}
            />
            <TextField
              label={t('plant.field.toxicParts')}
              name="petSafety.toxicParts"
              register={register}
              placeholder={t('form.hint.toxicPartsExample')}
            />
            <div className="sm:col-span-2">
              <TextField
                label={t('plant.field.safetyNotes')}
                name="petSafety.notes"
                register={register}
              />
            </div>
          </div>
        </Section>

        <Section title={t('form.section.biology')} defaultOpen={false}>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label={t('plant.field.family')}
              name="family"
              register={register}
              placeholder={t('form.hint.pendingResearch')}
            />
            <TextField
              label={t('plant.field.genus')}
              name="genus"
              register={register}
              placeholder={t('form.hint.pendingResearch')}
            />
            <TextField
              label={t('plant.field.originRegion')}
              name="originRegion"
              register={register}
              placeholder={t('form.hint.pendingResearch')}
            />
            <TextField
              label={t('plant.field.growthForm')}
              name="growthForm"
              register={register}
            />
            <TextField
              label={t('plant.field.matureSize')}
              name="matureSize"
              register={register}
            />
            <TextField
              label={t('plant.field.estimatedAge')}
              name="estimatedAge"
              register={register}
            />
            <div className="sm:col-span-2">
              <SelectField
                label={t('plant.field.lifeStage')}
                name="lifeStage"
                register={register}
                options={lifeStageOptions}
              />
            </div>
            <div className="sm:col-span-2">
              <TextField
                label={t('plant.field.description')}
                name="description"
                register={register}
              />
            </div>
            <div className="sm:col-span-2">
              <TextField
                label={t('plant.field.appearanceNotes')}
                name="appearanceNotes"
                register={register}
              />
            </div>
          </div>
        </Section>

        <Section title={t('form.section.personalNotes')} defaultOpen={false}>
          <div className="space-y-4">
            <TextField
              label={t('plant.field.personalNotes')}
              name="personalNotes"
              register={register}
            />
            <TextField
              label={t('plant.field.whyIBoughtIt')}
              name="whyIBoughtIt"
              register={register}
            />
            <TextField
              label={t('plant.field.favoriteFeatures')}
              name="favoriteFeatures"
              register={register}
            />
          </div>
        </Section>

        <p className="text-xs text-stone-400">{t('form.hint.careProfileLater')}</p>
      </div>

      {serverError && (
        <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {serverError}
        </p>
      )}

      <div className="mt-6 flex justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={submitting}
          className="rounded-full border border-stone-300 px-5 py-2 text-sm text-stone-600 hover:border-stone-500 hover:text-stone-800 disabled:opacity-50"
        >
          {t('common.cancel')}
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="rounded-full border border-stone-800 bg-stone-800 px-6 py-2 text-sm text-stone-50 hover:bg-stone-700 disabled:opacity-50"
        >
          {submitting ? t('common.working') : submitLabel}
        </button>
      </div>
    </form>
  )
}
