import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SafetyStatus } from '../domain/types'
import {
  filterPlants,
  sortPlants,
  spacePathNames,
  type PlantSortKey,
} from '../domain/plantQueries'
import { usePlants } from '../hooks/usePlants'
import { useSpaces } from '../hooks/useSpaces'
import { useObjectUrls } from '../hooks/useObjectUrl'
import { PlantCard } from '../components/PlantCard'

const selectCls =
  'rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-700 focus:border-stone-500 focus:outline-none'

export function PlantListPage() {
  const { t } = useTranslation()
  const { plants, loading, error } = usePlants()
  const { spaces, spacesById } = useSpaces()

  const [view, setView] = useState<'grid' | 'list'>('grid')
  const [spaceFilter, setSpaceFilter] = useState<string>('')
  const [safetyFilter, setSafetyFilter] = useState<string>('')
  const [sortKey, setSortKey] = useState<PlantSortKey>('recentlyAdded')

  const visible = useMemo(() => {
    const filtered = filterPlants(plants, {
      spaceId: spaceFilter === '' ? null : spaceFilter,
      safety: (safetyFilter === '' ? null : safetyFilter) as SafetyStatus | null,
    })
    return sortPlants(filtered, sortKey)
  }, [plants, spaceFilter, safetyFilter, sortKey])

  // 封面批量加载（Phase 4 §4）：plants → unique coverPhotoIds → bulkGet Blob，
  // 只读当前列表需要的封面，无 cover 走占位
  const coverPhotoIds = useMemo(
    () => plants.map((p) => p.coverPhotoId).filter((id): id is string => id !== null),
    [plants],
  )
  const coverUrls = useObjectUrls(coverPhotoIds)

  // Space 筛选选项：按树序铺平，显示完整路径
  const spaceOptions = useMemo(() => {
    const options = spaces.map((s) => ({
      id: s.id,
      path: spacePathNames(s.id, spacesById).join(' / '),
    }))
    return options.sort((a, b) => a.path.localeCompare(b.path, 'zh-Hans-CN'))
  }, [spaces, spacesById])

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

  return (
    <div>
      <header className="mb-8">
        <p className="text-[10px] uppercase tracking-[0.25em] text-stone-400">
          {t('plants.subtitle')}
        </p>
        <h1 className="mt-1 font-serif text-2xl text-stone-900">{t('plants.title')}</h1>
      </header>

      {/* 筛选 / 排序 / 视图切换 */}
      <div className="mb-8 flex flex-wrap items-center gap-3">
        <select
          aria-label={t('plants.filter.space')}
          className={selectCls}
          value={spaceFilter}
          onChange={(e) => setSpaceFilter(e.target.value)}
        >
          <option value="">{t('plants.filter.allSpaces')}</option>
          {spaceOptions.map((o) => (
            <option key={o.id} value={o.id}>
              {o.path}
            </option>
          ))}
        </select>

        <select
          aria-label={t('plants.filter.safety')}
          className={selectCls}
          value={safetyFilter}
          onChange={(e) => setSafetyFilter(e.target.value)}
        >
          <option value="">{t('plants.filter.allSafety')}</option>
          <option value="safe">{t('plant.petSafety.safe')}</option>
          <option value="unsafe">{t('plant.petSafety.unsafe')}</option>
          <option value="unknown">{t('plant.petSafety.unknown')}</option>
        </select>

        <select
          aria-label={t('plants.sortLabel')}
          className={selectCls}
          value={sortKey}
          onChange={(e) => setSortKey(e.target.value as PlantSortKey)}
        >
          <option value="name">{t('plants.sort.name')}</option>
          <option value="recentlyAdded">{t('plants.sort.recentlyAdded')}</option>
          <option value="recentlyUpdated">{t('plants.sort.recentlyUpdated')}</option>
        </select>

        <div className="ml-auto flex overflow-hidden rounded-md border border-stone-300">
          {(['grid', 'list'] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={`px-3 py-1.5 text-xs ${
                view === v
                  ? 'bg-stone-800 text-stone-50'
                  : 'bg-white text-stone-500 hover:text-stone-800'
              }`}
            >
              {t(`plants.view.${v}`)}
            </button>
          ))}
        </div>
      </div>

      {plants.length === 0 ? (
        <div className="rounded-lg border border-dashed border-stone-300 px-6 py-20 text-center">
          <p className="font-serif text-stone-600">{t('plants.empty.title')}</p>
          <p className="mt-2 text-sm text-stone-400">{t('plants.empty.hint')}</p>
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-lg border border-dashed border-stone-300 px-6 py-20 text-center">
          <p className="text-sm text-stone-400">{t('plants.noResult')}</p>
        </div>
      ) : view === 'grid' ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {visible.map((plant) => (
            <PlantCard
              key={plant.id}
              plant={plant}
              spacePath={spacePathNames(plant.currentSpaceId, spacesById)}
              variant="grid"
              coverUrl={plant.coverPhotoId ? coverUrls.get(plant.coverPhotoId) : undefined}
            />
          ))}
        </div>
      ) : (
        <ul className="space-y-3">
          {visible.map((plant) => (
            <li key={plant.id}>
              <PlantCard
                plant={plant}
                spacePath={spacePathNames(plant.currentSpaceId, spacesById)}
                variant="list"
                coverUrl={plant.coverPhotoId ? coverUrls.get(plant.coverPhotoId) : undefined}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
