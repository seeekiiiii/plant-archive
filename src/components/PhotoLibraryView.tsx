import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Photo, Plant } from '../domain/types'
import { photoService, type PhotoReferenceSummary } from '../services/photoService'
import { plantService } from '../services/plantService'
import { PhotoThumb } from './PhotoThumb'
import { ConfirmDialog } from './ConfirmDialog'

/**
 * PhotoLibraryView（Phase 4 §7 Remove relation vs Permanent Delete）：
 * - 列出该植物的全部照片（仅元数据 + 当前可见缩略图）
 * - 每张可「设为封面」；已是封面显示标记，可在此移除封面
 * - 永久删除前展示引用摘要（Cover / CareLog / Observation / root photo），
 *   确认后同一事务清理全部引用 + 元数据 + Blob
 */
export function PhotoLibraryView({
  plant,
  photos,
  loading,
  error,
  onChanged,
}: {
  plant: Plant
  photos: Photo[]
  loading: boolean
  error: Error | null
  /** 删除 / 设封面后刷新（photos + plant） */
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const [deleteTarget, setDeleteTarget] = useState<Photo | null>(null)
  const [summary, setSummary] = useState<PhotoReferenceSummary | null>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [coverBusyId, setCoverBusyId] = useState<string | null>(null)

  async function openDelete(photo: Photo) {
    setActionError(null)
    setDeleteTarget(photo)
    setSummary(null)
    try {
      setSummary(await photoService.getPhotoReferenceSummary(photo.id))
    } catch (err) {
      console.error('[plant-archive] get photo reference summary failed:', err)
      setSummary(null)
    }
  }

  async function handleSetCover(photo: Photo) {
    setCoverBusyId(photo.id)
    setActionError(null)
    try {
      await plantService.setCoverPhoto(plant.id, photo.id)
      onChanged()
    } catch (err) {
      setActionError(t('photo.coverFailed'))
      console.error('[plant-archive] set cover failed:', err)
    } finally {
      setCoverBusyId(null)
    }
  }

  async function handleRemoveCover() {
    setCoverBusyId('remove')
    setActionError(null)
    try {
      await plantService.removeCoverPhoto(plant.id)
      onChanged()
    } catch (err) {
      setActionError(t('photo.coverRemoveFailed'))
      console.error('[plant-archive] remove cover failed:', err)
    } finally {
      setCoverBusyId(null)
    }
  }

  async function handleDeletePermanent() {
    if (!deleteTarget) return
    setBusy(true)
    setActionError(null)
    try {
      await photoService.deletePhotoPermanently(deleteTarget.id)
      setDeleteTarget(null)
      setSummary(null)
      onChanged()
    } catch (err) {
      setActionError(t('photo.deleteFailed'))
      console.error('[plant-archive] permanent delete photo failed:', err)
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return <p className="py-10 text-center text-sm text-stone-400">{t('common.loading')}</p>
  }
  if (error) {
    return (
      <div className="py-10 text-center">
        <p className="text-sm text-red-800">{t('common.loadError')}</p>
        <p className="mt-1 text-xs text-stone-400">{error.message}</p>
      </div>
    )
  }
  if (photos.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-stone-300 px-6 py-12 text-center">
        <p className="text-sm text-stone-400">{t('photo.libraryEmpty')}</p>
      </div>
    )
  }

  return (
    <div data-testid="photo-library">
      {actionError && (
        <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {actionError}
        </p>
      )}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {photos.map((photo) => {
          const isCover = plant.coverPhotoId === photo.id
          return (
            <div
              key={photo.id}
              className="overflow-hidden rounded-lg border border-stone-200 bg-white"
            >
              <PhotoThumb
                photoId={photo.id}
                alt={t('photo.alt')}
                className="relative flex h-36 items-center justify-center border-b border-stone-100 bg-stone-100/70"
                imgClassName="h-full w-full object-cover"
              />
              <div className="px-3 py-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-stone-500">{formatPhotoDate(photo.date)}</p>
                  {isCover && (
                    <span
                      data-testid="photo-cover-badge"
                      className="rounded-full bg-stone-800 px-2 py-0.5 text-[10px] text-stone-50"
                    >
                      {t('photo.isCover')}
                    </span>
                  )}
                </div>
                {photo.note?.trim() && (
                  <p className="mt-1 line-clamp-2 text-xs text-stone-600">{photo.note}</p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {isCover ? (
                    <button
                      type="button"
                      data-testid="photo-remove-cover"
                      disabled={coverBusyId !== null}
                      onClick={handleRemoveCover}
                      className="rounded-full border border-stone-300 px-3 py-1 text-xs text-stone-600 hover:border-stone-600 hover:text-stone-900 disabled:opacity-50"
                    >
                      {t('photo.removeCover')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-testid="photo-set-cover"
                      disabled={coverBusyId !== null}
                      onClick={() => handleSetCover(photo)}
                      className="rounded-full border border-stone-300 px-3 py-1 text-xs text-stone-600 hover:border-stone-600 hover:text-stone-900 disabled:opacity-50"
                    >
                      {t('photo.setCover')}
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="photo-delete"
                    onClick={() => openDelete(photo)}
                    className="rounded-full border border-stone-300 px-3 py-1 text-xs text-stone-400 hover:border-red-700 hover:text-red-800"
                  >
                    {t('photo.delete')}
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title={t('photo.deletePermanent.title')}
        description={
          deleteTarget
            ? t('photo.deletePermanent.description', { count: summary?.totalReferences ?? 0 })
            : ''
        }
        confirmLabel={t('photo.deletePermanent.confirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={handleDeletePermanent}
        onCancel={() => {
          if (!busy) {
            setDeleteTarget(null)
            setSummary(null)
          }
        }}
        busy={busy}
      >
        {deleteTarget && summary && (
          <ul className="mt-3 space-y-1 text-sm text-stone-700">
            <li>
              {t('photo.reference.cover')}: {summary.coverOfPlantIds.length}
            </li>
            <li>
              {t('photo.reference.careLogs')}: {summary.careLogIds.length}
            </li>
            <li>
              {t('photo.reference.observations')}: {summary.observationIds.length}
            </li>
            <li>
              {t('photo.reference.rootPhotos')}: {summary.rootPhotoOfCareLogIds.length}
            </li>
          </ul>
        )}
      </ConfirmDialog>
    </div>
  )
}

function formatPhotoDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d)
}
