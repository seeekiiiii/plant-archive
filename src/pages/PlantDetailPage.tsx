import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { CareLog, Observation, Photo, Plant } from '../domain/types'
import { displayName } from '../domain/display'
import { isIssueCapable } from '../domain/observationOptions'
import { aggregatePetSafety, spacePathNames } from '../domain/plantQueries'
import { usePlant } from '../hooks/usePlant'
import { useSpaces } from '../hooks/useSpaces'
import { useCareLogs } from '../hooks/useCareLogs'
import { useObservations } from '../hooks/useObservations'
import { useActiveIssues } from '../hooks/useActiveIssues'
import { usePhotos } from '../hooks/usePhotos'
import { useTimeline } from '../hooks/useTimeline'
import { plantService } from '../services/plantService'
import { careLogService } from '../services/careLogService'
import { observationService } from '../services/observationService'
import { photoService } from '../services/photoService'
import { PetSafetyBadge } from '../components/PetSafetyBadge'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Sheet } from '../components/Sheet'
import { CareLogForm } from '../components/CareLogForm'
import { CareHistoryView } from '../components/CareHistoryView'
import { ObservationForm } from '../components/ObservationForm'
import { ObservationHistoryView } from '../components/ObservationHistoryView'
import { ActiveIssuesView } from '../components/ActiveIssuesView'
import { TimelineView } from '../components/TimelineView'
import { PhotoLibraryView } from '../components/PhotoLibraryView'
import { PhotoThumb } from '../components/PhotoThumb'

function formatNullable(v: string | null | undefined): string {
  const s = v?.trim()
  return s ? s : '—'
}

/** Quick Actions（§17 / §46）：Water / Log Care / Observation / Quick Photo 全部实装 */
function QuickActions({
  onWater,
  onLogCare,
  onObservation,
  onPhoto,
  watering,
  photoBusy,
}: {
  onWater: () => void
  onLogCare: () => void
  onObservation: () => void
  onPhoto: () => void
  watering: boolean
  photoBusy: boolean
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap gap-2" aria-label={t('plantDetail.quickActions')}>
      <button
        type="button"
        data-testid="quick-water"
        onClick={onWater}
        disabled={watering}
        className="rounded-full border border-stone-800 bg-stone-800 px-5 py-1.5 text-sm text-stone-50 transition-colors hover:bg-stone-700 disabled:opacity-50"
      >
        {t('plantDetail.action.water')}
      </button>
      <button
        type="button"
        data-testid="quick-observe"
        onClick={onObservation}
        className="rounded-full border border-stone-800 bg-stone-800 px-5 py-1.5 text-sm text-stone-50 transition-colors hover:bg-stone-700"
      >
        {t('plantDetail.action.observation')}
      </button>
      <button
        type="button"
        data-testid="quick-photo"
        onClick={onPhoto}
        disabled={photoBusy}
        className="rounded-full border border-stone-800 bg-stone-800 px-5 py-1.5 text-sm text-stone-50 transition-colors hover:bg-stone-700 disabled:opacity-50"
      >
        {photoBusy ? t('photo.uploading') : t('plantDetail.action.photo')}
      </button>
      <button
        type="button"
        data-testid="log-care"
        onClick={onLogCare}
        className="rounded-full border border-stone-400 bg-stone-50 px-5 py-1.5 text-sm text-stone-700 transition-colors hover:border-stone-700 hover:text-stone-900"
      >
        {t('plantDetail.action.logCare')}
      </button>
    </div>
  )
}

function FieldRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-b border-stone-100 py-3 sm:flex-row sm:gap-6">
      <dt className="w-40 shrink-0 text-xs tracking-wide text-stone-400">{label}</dt>
      <dd className="text-sm text-stone-800">{value}</dd>
    </div>
  )
}

function PetSafetyDetails({ plant }: { plant: Plant }) {
  const { t } = useTranslation()
  const ps = plant.petSafety
  const toxicParts =
    ps.toxicParts.length > 0 ? ps.toxicParts.join('、') : '—'
  return (
    <dl>
      <FieldRow label={t('plant.field.dogSafe')} value={t(`plant.petSafety.${ps.dogSafe}`)} />
      <FieldRow label={t('plant.field.catSafe')} value={t(`plant.petSafety.${ps.catSafe}`)} />
      <FieldRow
        label={t('plant.field.toxicityLevel')}
        value={t(`plant.toxicity.${ps.toxicityLevel}`)}
      />
      <FieldRow label={t('plant.field.toxicParts')} value={toxicParts} />
      <FieldRow label={t('plant.field.safetyNotes')} value={formatNullable(ps.notes)} />
    </dl>
  )
}

function ProfileView({ plant }: { plant: Plant }) {
  const { t } = useTranslation()
  return (
    <div className="space-y-10">
      <section>
        <h3 className="mb-3 text-xs font-medium uppercase tracking-[0.15em] text-stone-400">
          {t('form.section.basicInfo')}
        </h3>
        <dl>
          <FieldRow label={t('plant.field.commonName')} value={plant.commonName} />
          <FieldRow label={t('plant.field.nickname')} value={formatNullable(plant.nickname)} />
          <FieldRow
            label={t('plant.field.scientificName')}
            value={
              plant.scientificName ?? (
                <span className="text-stone-400">{t('common.pendingResearch')}</span>
              )
            }
          />
          <FieldRow
            label={t('plant.field.cultivar')}
            value={plant.cultivar ?? <span className="text-stone-400">{t('common.pendingResearch')}</span>}
          />
          <FieldRow label={t('plant.field.description')} value={formatNullable(plant.description)} />
          <FieldRow label={t('plant.field.appearanceNotes')} value={formatNullable(plant.appearanceNotes)} />
        </dl>
      </section>

      <section>
        <h3 className="mb-3 text-xs font-medium uppercase tracking-[0.15em] text-stone-400">
          {t('form.section.acquisition')}
        </h3>
        <dl>
          <FieldRow label={t('plant.field.acquiredDate')} value={formatNullable(plant.acquiredDate)} />
          <FieldRow label={t('plant.field.source')} value={formatNullable(plant.source)} />
          <FieldRow
            label={t('plant.field.purchasePrice')}
            value={
              plant.purchasePrice !== null
                ? `${plant.purchasePrice} ${plant.purchaseCurrency ?? ''}`.trim()
                : '—'
            }
          />
          <FieldRow
            label={t('plant.field.conditionAtAcquisition')}
            value={formatNullable(plant.conditionAtAcquisition)}
          />
        </dl>
      </section>

      <section>
        <h3 className="mb-3 text-xs font-medium uppercase tracking-[0.15em] text-stone-400">
          {t('form.section.biology')}
        </h3>
        <dl>
          <FieldRow
            label={t('plant.field.family')}
            value={plant.family ?? <span className="text-stone-400">{t('common.pendingResearch')}</span>}
          />
          <FieldRow
            label={t('plant.field.genus')}
            value={plant.genus ?? <span className="text-stone-400">{t('common.pendingResearch')}</span>}
          />
          <FieldRow
            label={t('plant.field.originRegion')}
            value={plant.originRegion ?? <span className="text-stone-400">{t('common.pendingResearch')}</span>}
          />
          <FieldRow label={t('plant.field.growthForm')} value={formatNullable(plant.growthForm)} />
          <FieldRow label={t('plant.field.matureSize')} value={formatNullable(plant.matureSize)} />
          <FieldRow label={t('plant.field.estimatedAge')} value={formatNullable(plant.estimatedAge)} />
          <FieldRow
            label={t('plant.field.lifeStage')}
            value={plant.lifeStage ? t(`plant.lifeStage.${plant.lifeStage}`) : '—'}
          />
        </dl>
      </section>

      <section>
        <h3 className="mb-3 text-xs font-medium uppercase tracking-[0.15em] text-stone-400">
          {t('form.section.personalNotes')}
        </h3>
        <dl>
          <FieldRow label={t('plant.field.personalNotes')} value={formatNullable(plant.personalNotes)} />
          <FieldRow label={t('plant.field.whyIBoughtIt')} value={formatNullable(plant.whyIBoughtIt)} />
          <FieldRow label={t('plant.field.favoriteFeatures')} value={formatNullable(plant.favoriteFeatures)} />
        </dl>
      </section>

      <section>
        <h3 className="mb-3 text-xs font-medium uppercase tracking-[0.15em] text-stone-400">
          {t('form.section.petSafety')}
        </h3>
        <PetSafetyDetails plant={plant} />
      </section>
    </div>
  )
}

function OverviewView({ plant, spacePath }: { plant: Plant; spacePath: string[] }) {
  const { t } = useTranslation()
  return (
    <div className="space-y-10">
      <section>
        <h3 className="mb-3 text-xs font-medium uppercase tracking-[0.15em] text-stone-400">
          {t('plantDetail.overview.now')}
        </h3>
        <dl>
          <FieldRow
            label={t('plant.space')}
            value={spacePath.length > 0 ? spacePath.join(' / ') : '—'}
          />
          <FieldRow
            label={t('plantDetail.overview.acquired')}
            value={formatNullable(plant.acquiredDate)}
          />
          <FieldRow
            label={t('plant.field.lifeStage')}
            value={plant.lifeStage ? t(`plant.lifeStage.${plant.lifeStage}`) : '—'}
          />
        </dl>
      </section>
      <section>
        <h3 className="mb-3 text-xs font-medium uppercase tracking-[0.15em] text-stone-400">
          {t('plantDetail.overview.safety')}
        </h3>
        <PetSafetyDetails plant={plant} />
      </section>
      {plant.description && (
        <section>
          <h3 className="mb-3 text-xs font-medium uppercase tracking-[0.15em] text-stone-400">
            {t('plant.field.description')}
          </h3>
          <p className="text-sm leading-relaxed text-stone-700">{plant.description}</p>
        </section>
      )}
    </div>
  )
}

/**
 * 封面区（Phase 4 §4）：Add / Change / Remove Cover。
 * 上传新照片 → 立即设为封面（同一文件只会写一份 Photo + Blob）；
 * Remove 只解除 relation，不删除照片。
 */
function CoverSection({
  plant,
  onChanged,
}: {
  plant: Plant
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleFiles(files: FileList | null) {
    const file = files?.[0]
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      const photoId = await photoService.createPhoto({
        plantId: plant.id,
        blob: file,
        originalFileName: file.name,
        type: 'growth',
      })
      await plantService.setCoverPhoto(plant.id, photoId)
      onChanged()
    } catch (err) {
      const code =
        err instanceof Error ? (err as Error & { code?: string }).code : ''
      if (code === 'HEIC_NOT_SUPPORTED') setError(t('photo.error.heic'))
      else if (code === 'UNSUPPORTED_IMAGE_FORMAT') setError(t('photo.error.unsupported'))
      else setError(t('photo.coverFailed'))
      console.error('[plant-archive] set cover failed:', err)
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  async function handleRemove() {
    setBusy(true)
    setError(null)
    try {
      await plantService.removeCoverPhoto(plant.id)
      onChanged()
    } catch (err) {
      setError(t('photo.coverRemoveFailed'))
      console.error('[plant-archive] remove cover failed:', err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section data-testid="cover-section">
      <h3 className="mb-3 text-xs font-medium uppercase tracking-[0.15em] text-stone-400">
        {t('photo.coverTitle')}
      </h3>
      <div className="flex items-start gap-4">
        {plant.coverPhotoId ? (
          <PhotoThumb
            photoId={plant.coverPhotoId}
            alt={t('photo.alt')}
            className="h-28 w-28 shrink-0 overflow-hidden rounded-lg border border-stone-200 bg-stone-100"
            imgClassName="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-28 w-28 shrink-0 items-center justify-center rounded-lg border border-dashed border-stone-300 bg-stone-100/70">
            <span className="text-2xl text-stone-300">❦</span>
          </div>
        )}
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="cover-add"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className="rounded-full border border-stone-800 bg-stone-800 px-4 py-1.5 text-sm text-stone-50 hover:bg-stone-700 disabled:opacity-50"
            >
              {plant.coverPhotoId ? t('photo.changeCover') : t('photo.addCover')}
            </button>
            {plant.coverPhotoId && (
              <button
                type="button"
                data-testid="cover-remove"
                disabled={busy}
                onClick={handleRemove}
                className="rounded-full border border-stone-300 px-4 py-1.5 text-sm text-stone-600 hover:border-stone-600 hover:text-stone-900 disabled:opacity-50"
              >
                {t('photo.removeCover')}
              </button>
            )}
          </div>
          {error && (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {error}
            </p>
          )}
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        data-testid="cover-input"
        onChange={(e) => handleFiles(e.target.files)}
      />
    </section>
  )
}

export function PlantDetailPage() {
  const { t } = useTranslation()
  const { plantId } = useParams<{ plantId: string }>()
  const navigate = useNavigate()
  const { plant, notFound, loading, error, reload: reloadPlant } = usePlant(plantId)
  const { spaces, spacesById } = useSpaces()
  const { logs: careLogs, loading: careLoading, error: careError, reload: reloadCareLogs } =
    useCareLogs(plantId)
  const {
    observations,
    loading: obsLoading,
    error: obsError,
    reload: reloadObservations,
  } = useObservations(plantId)
  const {
    issues,
    loading: issuesLoading,
    error: issuesError,
    reload: reloadIssues,
  } = useActiveIssues(plantId)
  const { photos, loading: photosLoading, error: photosError, reload: reloadPhotos } =
    usePhotos(plantId)
  // Timeline（§9）：派生视图，与各 tab 共享同一批数据（单一数据源，reload 即重算）
  const timelineItems = useTimeline({
    plant,
    careLogs,
    observations,
    photos,
  })

  const [tab, setTab] = useState<
    'overview' | 'care' | 'profile' | 'issues' | 'observations' | 'timeline'
  >('overview')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  // Quick Water（§17）：一次点击直接保存，不先打开表单
  const [watering, setWatering] = useState(false)
  const [waterFeedback, setWaterFeedback] = useState<{ logId: string } | null>(null)

  // Log Care / 编辑
  const [careFormOpen, setCareFormOpen] = useState(false)
  const [careFormInitial, setCareFormInitial] = useState<CareLog | undefined>(undefined)

  // 删除养护记录（轻量确认）
  const [deleteLog, setDeleteLog] = useState<CareLog | null>(null)
  const [deleteLogBusy, setDeleteLogBusy] = useState(false)
  const [deleteLogError, setDeleteLogError] = useState<string | null>(null)

  // Observation（Phase 3）：创建 / 编辑共用抽屉；保存后轻量反馈
  const [obsFormOpen, setObsFormOpen] = useState(false)
  const [obsFormInitial, setObsFormInitial] = useState<Observation | undefined>(undefined)
  const [obsFeedback, setObsFeedback] = useState<Observation | null>(null)

  // 删除观察记录（轻量确认）
  const [deleteObs, setDeleteObs] = useState<Observation | null>(null)
  const [deleteObsBusy, setDeleteObsBusy] = useState(false)
  const [deleteObsError, setDeleteObsError] = useState<string | null>(null)

  // Quick Photo（Phase 4 §3）：一次点击即上传（plantId=current, type=growth, date=now）
  const quickPhotoRef = useRef<HTMLInputElement>(null)
  const [quickPhotoBusy, setQuickPhotoBusy] = useState(false)
  const [photoFeedback, setPhotoFeedback] = useState<Photo | null>(null)
  const [quickPhotoError, setQuickPhotoError] = useState<string | null>(null)

  if (loading) {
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
  if (notFound || !plant) {
    return (
      <div className="py-20 text-center">
        <p className="font-serif text-stone-600">{t('plantDetail.notFound')}</p>
        <Link
          to="/plants"
          className="mt-4 inline-block text-sm text-stone-500 underline underline-offset-4 hover:text-stone-800"
        >
          {t('plantDetail.backToList')}
        </Link>
      </div>
    )
  }

  const spacePath = spacePathNames(plant.currentSpaceId, spacesById)
  const showCommonName = plant.nickname !== null && plant.nickname.trim() !== ''

  async function handleQuickWater() {
    if (!plant) return
    setWatering(true)
    try {
      const logId = await careLogService.quickWater(plant.id)
      setWaterFeedback({ logId })
      reloadCareLogs()
    } catch (err) {
      console.error('[plant-archive] quick water failed:', err)
    } finally {
      setWatering(false)
    }
  }

  async function handleAddWaterDetails() {
    if (!waterFeedback || !plant) return
    const log = await careLogService.getById(waterFeedback.logId)
    if (log) {
      setWaterFeedback(null)
      setCareFormInitial(log)
      setCareFormOpen(true)
    }
  }

  function openCreateCare() {
    setCareFormInitial(undefined)
    setCareFormOpen(true)
  }

  function openEditCare(log: CareLog) {
    setCareFormInitial(log)
    setCareFormOpen(true)
  }

  // ---------- Observation（Phase 3） ----------
  function openCreateObservation() {
    setObsFormInitial(undefined)
    setObsFeedback(null)
    setObsFormOpen(true)
  }

  function openEditObservation(obs: Observation) {
    setObsFormInitial(obs)
    setObsFormOpen(true)
  }

  async function handleTrackFeedback() {
    if (!obsFeedback || obsFeedback.issueId) return
    try {
      await observationService.trackAsIssue(obsFeedback.id)
      setObsFeedback(null)
      reloadObservations()
      reloadIssues()
    } catch (err) {
      console.error('[plant-archive] track as issue failed:', err)
      setObsFeedback(null)
      reloadObservations()
      reloadIssues()
    }
  }

  async function handleDeleteObservation() {
    if (!deleteObs) return
    setDeleteObsBusy(true)
    setDeleteObsError(null)
    try {
      await observationService.deleteObservation(deleteObs.id)
      setDeleteObs(null)
      reloadObservations()
      reloadIssues()
    } catch (err) {
      setDeleteObsError(t('observation.deleteFailed'))
      console.error('[plant-archive] delete observation failed:', err)
    } finally {
      setDeleteObsBusy(false)
    }
  }

  async function handleDeleteCareLog() {
    if (!deleteLog) return
    setDeleteLogBusy(true)
    setDeleteLogError(null)
    try {
      await careLogService.deleteCareLog(deleteLog.id)
      setDeleteLog(null)
      reloadCareLogs()
      // 若删除的是 relocation，当前位置可能恢复
      reloadPlant()
    } catch (err) {
      // 删除失败：保留数据并提示
      setDeleteLogError(t('care.deleteFailed'))
      console.error('[plant-archive] delete care log failed:', err)
    } finally {
      setDeleteLogBusy(false)
    }
  }

  async function handleQuickPhotoFiles(files: FileList | null) {
    const file = files?.[0]
    if (!plant || !file) return
    setQuickPhotoBusy(true)
    setQuickPhotoError(null)
    try {
      // Quick Photo（§3）：type=growth, date=now，高频路径不加更多字段
      const photoId = await photoService.createPhoto({
        plantId: plant.id,
        blob: file,
        originalFileName: file.name,
        type: 'growth',
      })
      const photo = await photoService.getPhoto(photoId)
      if (photo) setPhotoFeedback(photo)
      reloadPhotos()
    } catch (err) {
      const code =
        err instanceof Error ? (err as Error & { code?: string }).code : ''
      if (code === 'HEIC_NOT_SUPPORTED') setQuickPhotoError(t('photo.error.heic'))
      else if (code === 'UNSUPPORTED_IMAGE_FORMAT')
        setQuickPhotoError(t('photo.error.unsupported'))
      else setQuickPhotoError(t('photo.error.uploadFailed'))
      console.error('[plant-archive] quick photo failed:', err)
    } finally {
      setQuickPhotoBusy(false)
      if (quickPhotoRef.current) quickPhotoRef.current.value = ''
    }
  }

  async function handleDelete() {
    if (!plant) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await plantService.deletePlant(plant.id)
      navigate('/plants')
    } catch (err) {
      setDeleteError(t('plantDetail.deleteFailed'))
      console.error('[plant-archive] delete plant failed:', err)
      setDeleting(false)
    }
  }

  return (
    <div>
      <header className="mb-8">
        <p className="text-[10px] uppercase tracking-[0.25em] text-stone-400">
          {t('plantDetail.archive')}
        </p>
        <h1 className="mt-1 font-serif text-3xl text-stone-900">{displayName(plant)}</h1>
        {showCommonName && (
          <p className="mt-1 text-sm text-stone-500">{plant.commonName}</p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-stone-500">
          <span data-testid="plant-space-path">
            {spacePath.length > 0 ? spacePath.join(' / ') : t('plant.spaceUnassigned')}
          </span>
          <PetSafetyBadge status={aggregatePetSafety(plant)} />
        </div>
        <div className="mt-5">
          <QuickActions
            onWater={handleQuickWater}
            onLogCare={openCreateCare}
            onObservation={openCreateObservation}
            onPhoto={() => quickPhotoRef.current?.click()}
            watering={watering}
            photoBusy={quickPhotoBusy}
          />
          {/* Quick Photo：隐藏文件输入（§3 高频路径：plantId=current, type=growth, date=now） */}
          <input
            ref={quickPhotoRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            data-testid="quick-photo-input"
            onChange={(e) => handleQuickPhotoFiles(e.target.files)}
          />
        </div>
        {/* Quick Photo 轻量反馈（Phase 4 §3）：已上传 + 可关闭 */}
        {photoFeedback && (
          <div
            data-testid="photo-feedback"
            className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-stone-200 bg-stone-100/70 px-4 py-2.5 text-sm text-stone-700"
          >
            <span>{t('photo.quickDone')}</span>
            <button
              type="button"
              onClick={() => setPhotoFeedback(null)}
              aria-label={t('common.close')}
              className="ml-auto text-xs text-stone-400 hover:text-stone-700"
            >
              ✕
            </button>
          </div>
        )}
        {quickPhotoError && (
          <p
            data-testid="quick-photo-error"
            className="mt-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {quickPhotoError}
          </p>
        )}
        {/* Quick Water 轻量反馈（§17）：已记录 + 可选添加详情 */}
        {waterFeedback && (
          <div
            data-testid="water-feedback"
            className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-stone-200 bg-stone-100/70 px-4 py-2.5 text-sm text-stone-700"
          >
            <span>{t('care.quickWaterDone')}</span>
            <button
              type="button"
              onClick={handleAddWaterDetails}
              className="text-stone-500 underline underline-offset-4 hover:text-stone-900"
            >
              {t('care.addDetails')}
            </button>
            <button
              type="button"
              onClick={() => setWaterFeedback(null)}
              aria-label={t('common.close')}
              className="ml-auto text-xs text-stone-400 hover:text-stone-700"
            >
              ✕
            </button>
          </div>
        )}
        {/* Quick Observation 轻量反馈（Phase 3 §1）：已记录观察 + 添加详情（+ 跟踪此问题） */}
        {obsFeedback && (
          <div
            data-testid="observation-feedback"
            className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-stone-200 bg-stone-100/70 px-4 py-2.5 text-sm text-stone-700"
          >
            <span>{t('observation.quickDone')}</span>
            <button
              type="button"
              onClick={() => {
                setObsFeedback(null)
                openEditObservation(obsFeedback)
              }}
              className="text-stone-500 underline underline-offset-4 hover:text-stone-900"
            >
              {t('observation.addDetails')}
            </button>
            {!obsFeedback.issueId && isIssueCapable(obsFeedback.type) && (
              <button
                type="button"
                data-testid="observation-track"
                onClick={handleTrackFeedback}
                className="text-stone-500 underline underline-offset-4 hover:text-stone-900"
              >
                {t('observation.trackIssue')}
              </button>
            )}
            <button
              type="button"
              onClick={() => setObsFeedback(null)}
              aria-label={t('common.close')}
              className="ml-auto text-xs text-stone-400 hover:text-stone-700"
            >
              ✕
            </button>
          </div>
        )}
      </header>

      <nav className="mb-8 flex gap-6 border-b border-stone-200 text-sm">
        {(
          [
            'overview',
            'care',
            'issues',
            'observations',
            'timeline',
            'profile',
          ] as const
        ).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`-mb-px border-b-2 pb-2 ${
              tab === key
                ? 'border-stone-800 text-stone-900'
                : 'border-transparent text-stone-400 hover:text-stone-700'
            }`}
          >
            {t(`plantDetail.tab.${key}`)}
          </button>
        ))}
        <span className="ml-auto pb-2">
          <Link
            to={`/plants/${plant.id}/edit`}
            className="text-stone-500 underline underline-offset-4 hover:text-stone-900"
          >
            {t('plantDetail.edit')}
          </Link>
        </span>
      </nav>

      {tab === 'overview' && <OverviewView plant={plant} spacePath={spacePath} />}
      {tab === 'care' && (
        <CareHistoryView
          logs={careLogs}
          spacesById={spacesById}
          loading={careLoading}
          error={careError}
          onEdit={openEditCare}
          onDelete={(log) => {
            setDeleteLogError(null)
            setDeleteLog(log)
          }}
        />
      )}
      {tab === 'issues' && (
        <ActiveIssuesView
          issues={issues}
          plantId={plant.id}
          loading={issuesLoading}
          error={issuesError}
        />
      )}
      {tab === 'observations' && (
        <ObservationHistoryView
          observations={observations}
          loading={obsLoading}
          error={obsError}
          onEdit={openEditObservation}
          onDelete={(obs) => {
            setDeleteObsError(null)
            setDeleteObs(obs)
          }}
        />
      )}
      {tab === 'profile' && <ProfileView plant={plant} />}
      {tab === 'timeline' && (
        <TimelineView
          items={timelineItems}
          loading={careLoading || obsLoading || photosLoading}
          error={careError ?? obsError ?? photosError}
        />
      )}
      {tab === 'profile' && (
        <section className="mt-12 space-y-12 border-t border-stone-200 pt-8">
          <CoverSection
            plant={plant}
            onChanged={() => {
              reloadPlant()
              reloadPhotos()
            }}
          />
          <section>
            <h3 className="mb-3 text-xs font-medium uppercase tracking-[0.15em] text-stone-400">
              {t('photo.libraryTitle')}
            </h3>
            <PhotoLibraryView
              plant={plant}
              photos={photos}
              loading={photosLoading}
              error={photosError}
              onChanged={() => {
                reloadPhotos()
                reloadPlant()
              }}
            />
          </section>
        </section>
      )}

      {tab === 'profile' && (
        <section className="mt-12 border-t border-stone-200 pt-6">
          <button
            type="button"
            onClick={() => setDeleteOpen(true)}
            className="text-sm text-stone-400 underline underline-offset-4 hover:text-red-800"
          >
            {t('plantDetail.delete')}
          </button>
        </section>
      )}

      {deleteError && (
        <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {deleteError}
        </p>
      )}

      <ConfirmDialog
        open={deleteOpen}
        title={t('plantDetail.deleteConfirm.title')}
        description={t('plantDetail.deleteConfirm.description', {
          name: displayName(plant),
        })}
        confirmLabel={t('plantDetail.deleteConfirm.confirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={handleDelete}
        onCancel={() => setDeleteOpen(false)}
        busy={deleting}
      />

      {/* Log Care / 编辑养护记录：抽屉，不进路由 */}
      <Sheet
        open={careFormOpen}
        title={
          careFormInitial
            ? t('care.formTitle.edit')
            : t('care.formTitle.create')
        }
        onClose={() => setCareFormOpen(false)}
      >
        <CareLogForm
          plant={plant}
          spaces={spaces}
          spacesById={spacesById}
          initial={careFormInitial}
          onSaved={() => {
            setCareFormOpen(false)
            reloadCareLogs()
            reloadPlant()
          }}
          onCancel={() => setCareFormOpen(false)}
        />
      </Sheet>

      {/* 删除养护记录：轻量确认 */}
      <ConfirmDialog
        open={deleteLog !== null}
        title={t('care.deleteConfirm.title')}
        description={
          deleteLog
            ? t('care.deleteConfirm.description', {
                type: t(`care.type.${deleteLog.type}`),
              })
            : ''
        }
        confirmLabel={t('care.deleteConfirm.confirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={handleDeleteCareLog}
        onCancel={() => setDeleteLog(null)}
        busy={deleteLogBusy}
      />
      {deleteLogError && (
        <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {deleteLogError}
        </p>
      )}

      {/* Observation：创建 / 编辑共用抽屉（Phase 3 §1 / §13） */}
      <Sheet
        open={obsFormOpen}
        title={
          obsFormInitial
            ? t('observation.formTitle.edit')
            : t('observation.formTitle.create')
        }
        onClose={() => setObsFormOpen(false)}
      >
        <ObservationForm
          plant={plant}
          initial={obsFormInitial}
          onSaved={(observationId) => {
            const wasEdit = obsFormInitial !== undefined
            // 保存后回读记录：创建模式显示反馈条（添加详情 / 跟踪此问题），编辑模式仅刷新
            void observationService.getObservation(observationId).then((obs) => {
              setObsFormOpen(false)
              reloadObservations()
              reloadIssues()
              if (obs && !wasEdit) setObsFeedback(obs)
            })
          }}
          onCancel={() => setObsFormOpen(false)}
        />
      </Sheet>

      {/* 删除观察记录：轻量确认 */}
      <ConfirmDialog
        open={deleteObs !== null}
        title={t('observation.deleteConfirm.title')}
        description={
          deleteObs
            ? t('observation.deleteConfirm.description', {
                type: t(`observation.type.${deleteObs.type}`),
              })
            : ''
        }
        confirmLabel={t('observation.deleteConfirm.confirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={handleDeleteObservation}
        onCancel={() => setDeleteObs(null)}
        busy={deleteObsBusy}
      />
      {deleteObsError && (
        <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {deleteObsError}
        </p>
      )}
    </div>
  )
}
