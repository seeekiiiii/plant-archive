import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { Plant } from '../domain/types'
import { displayName } from '../domain/display'
import { aggregatePetSafety } from '../domain/plantQueries'
import { PetSafetyBadge } from './PetSafetyBadge'

/**
 * 封面（Phase 4 §4）：有 coverPhotoId + 已加载 coverUrl 显示真实封面，
 * 无 cover / 加载中 / 加载失败一律回退中性占位（不破坏布局、不扫描 Blob）。
 */
function Cover({
  variant,
  url,
}: {
  variant: 'grid' | 'list'
  url: string | null | undefined
}) {
  if (variant === 'list') {
    return url ? (
      <img
        src={url}
        alt=""
        data-testid="plant-card-cover-img"
        className="h-12 w-12 shrink-0 rounded-md border border-stone-200 object-cover"
      />
    ) : (
      <div
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-stone-100"
        aria-hidden="true"
      >
        <span className="text-stone-300">❦</span>
      </div>
    )
  }
  return url ? (
    <img
      src={url}
      alt=""
      data-testid="plant-card-cover-img"
      className="h-36 w-full border-b border-stone-100 object-cover"
    />
  ) : (
    <div
      className="flex h-36 items-center justify-center border-b border-stone-100 bg-stone-100/70"
      aria-hidden="true"
    >
      <span className="text-2xl text-stone-300">❦</span>
    </div>
  )
}

export function PlantCard({
  plant,
  spacePath,
  variant,
  coverUrl,
}: {
  plant: Plant
  /** 已算好的空间路径名，如 ['家','客厅','植物区'] */
  spacePath: string[]
  variant: 'grid' | 'list'
  /** 列表页批量加载后传入的 object URL（无封面 / 未加载为 undefined） */
  coverUrl?: string | null
}) {
  const { t } = useTranslation()
  const name = displayName(plant)
  const showCommonName = plant.nickname !== null && plant.nickname.trim() !== ''
  const safety = aggregatePetSafety(plant)

  if (variant === 'list') {
    return (
      <Link
        to={`/plants/${plant.id}`}
        className="flex items-center gap-4 rounded-lg border border-stone-200 bg-white px-5 py-4 transition-colors hover:border-stone-400"
      >
        <Cover variant="list" url={coverUrl} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-serif text-stone-900">{name}</p>
          {showCommonName && (
            <p className="truncate text-xs text-stone-500">{plant.commonName}</p>
          )}
          <p className="mt-0.5 truncate text-xs text-stone-400">
            {spacePath.length > 0 ? spacePath.join(' / ') : t('plant.spaceUnassigned')}
          </p>
        </div>
        <PetSafetyBadge status={safety} />
      </Link>
    )
  }

  return (
    <Link
      to={`/plants/${plant.id}`}
      className="group block overflow-hidden rounded-lg border border-stone-200 bg-white transition-colors hover:border-stone-400"
    >
      <Cover variant="grid" url={coverUrl} />
      <div className="px-4 py-4">
        <p className="truncate font-serif text-stone-900">{name}</p>
        {showCommonName && (
          <p className="truncate text-xs text-stone-500">{plant.commonName}</p>
        )}
        <p className="mt-1 truncate text-xs text-stone-400">
          {spacePath.length > 0 ? spacePath.join(' / ') : t('plant.spaceUnassigned')}
        </p>
        <div className="mt-3">
          <PetSafetyBadge status={safety} />
        </div>
      </div>
    </Link>
  )
}
