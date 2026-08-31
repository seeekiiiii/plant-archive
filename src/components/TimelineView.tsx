import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  itemPhotoIds,
  type TimelineFilter,
  type TimelineItem,
} from '../domain/timeline'
import { useObjectUrls } from '../hooks/useObjectUrl'

/**
 * TimelineView（Phase 4 §14）：calm / editorial / personal archive 风格。
 * - 左栏日期列（SEP 12 / 19:20），正文时间线 + 圆点
 * - kind 徽标（Acquired / Care / Observation / Photo）
 * - 被 Care / Observation / Repotting 引用的照片随宿主事件展示，不重复
 * - 筛选：All / Care / Observation / Photos
 */

const FILTERS: TimelineFilter[] = ['all', 'care', 'observation', 'photos']

const filterBtnCls = (active: boolean) =>
  `rounded-full px-4 py-1.5 text-sm transition-colors ${
    active
      ? 'border border-stone-800 bg-stone-800 text-stone-50'
      : 'border border-stone-300 bg-white text-stone-600 hover:border-stone-500 hover:text-stone-900'
  }`

function formatDate(iso: string, lang: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : 'en-US', {
    month: 'short',
    day: '2-digit',
  })
    .format(d)
    .toUpperCase()
}

function formatTime(iso: string, lang: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d)
}

export function TimelineView({
  items,
  loading,
  error,
}: {
  items: TimelineItem[]
  loading: boolean
  error: Error | null
}) {
  const { t, i18n } = useTranslation()
  const [filter, setFilter] = useState<TimelineFilter>('all')

  const visible = useMemo(
    () => (filter === 'all' ? items : items.filter((item) => {
      if (filter === 'care') return item.kind === 'care'
      if (filter === 'observation') return item.kind === 'observation'
      if (item.kind === 'photo') return true
      return itemPhotoIds(item).length > 0
    })),
    [items, filter],
  )

  // 只读取当前可见项需要的 Blob（§16 性能边界）
  const neededPhotoIds = useMemo(
    () => visible.flatMap((item) => itemPhotoIds(item)),
    [visible],
  )
  const photoUrls = useObjectUrls(neededPhotoIds)
  const lang = i18n.language

  let body: React.ReactNode
  if (loading) {
    body = <p className="py-12 text-center text-sm text-stone-400">{t('common.loading')}</p>
  } else if (error) {
    body = (
      <div className="py-12 text-center">
        <p className="text-sm text-red-800">{t('common.loadError')}</p>
        <p className="mt-1 text-xs text-stone-400">{error.message}</p>
      </div>
    )
  } else if (visible.length === 0) {
    body = (
      <div className="rounded-lg border border-dashed border-stone-300 px-6 py-16 text-center">
        <p className="font-serif text-stone-600">{t('timeline.empty')}</p>
      </div>
    )
  } else {
    body = (
      <div className="space-y-0">
        {visible.map((item) => (
          <TimelineRow key={item.id} item={item} lang={lang} photoUrls={photoUrls} />
        ))}
      </div>
    )
  }

  return (
    <div data-testid="timeline-view">
      <div className="mb-8 flex flex-wrap gap-2" role="tablist" aria-label={t('timeline.filterLabel')}>
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filter === f}
            data-testid={`timeline-filter-${f}`}
            onClick={() => setFilter(f)}
            className={filterBtnCls(filter === f)}
          >
            {t(`timeline.filter.${f}`)}
          </button>
        ))}
      </div>
      {body}
    </div>
  )
}

function TimelineRow({
  item,
  lang,
  photoUrls,
}: {
  item: TimelineItem
  lang: string
  photoUrls: Map<string, string>
}) {
  const { t } = useTranslation()
  const photoIds = itemPhotoIds(item)
  const title = itemTitle(item, t)
  const description = itemDescription(item, t)
  const kindLabel = itemKindLabel(item, t)

  return (
    <div data-testid={`timeline-item-${item.kind}`} className="flex gap-4 sm:gap-6">
      <div className="w-16 shrink-0 pt-1 text-right sm:w-20">
        <p className="text-[11px] font-medium uppercase tracking-wide text-stone-500">
          {formatDate(item.date, lang)}
        </p>
        <p className="text-[11px] text-stone-400">{formatTime(item.date, lang)}</p>
      </div>
      <div className="relative flex-1 border-l border-stone-200 pb-8 pl-5 sm:pl-7">
        <span className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-stone-300 ring-1 ring-stone-300" />
        <p className="text-[10px] uppercase tracking-[0.15em] text-stone-400">
          {kindLabel}
        </p>
        <p className="mt-0.5 font-serif text-base text-stone-900">{title}</p>
        {description && (
          <p className="mt-1 max-w-xl text-sm leading-relaxed text-stone-600">
            {description}
          </p>
        )}
        {item.acquired && item.acquired.source && (
          <p className="mt-1 text-xs text-stone-400">
            {t('timeline.source', { source: item.acquired.source })}
          </p>
        )}
        {photoIds.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {photoIds.map((id) => {
              const url = photoUrls.get(id)
              if (!url) return null
              return (
                <img
                  key={id}
                  src={url}
                  alt={t('photo.alt')}
                  data-testid="timeline-photo-img"
                  className="h-16 w-16 rounded-md border border-stone-200 object-cover"
                />
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

function itemKindLabel(
  item: TimelineItem,
  t: (key: string) => string,
): string {
  if (item.kind === 'acquired') return t('timeline.kind.acquired')
  if (item.kind === 'photo') return t('timeline.kind.photo')
  if (item.kind === 'care' && item.careLog) return t(`care.type.${item.careLog.type}`)
  if (item.kind === 'observation' && item.observation)
    return t(`observation.type.${item.observation.type}`)
  return ''
}

function itemTitle(
  item: TimelineItem,
  t: (key: string) => string,
): string {
  if (item.kind === 'acquired') return t('timeline.acquiredTitle')
  if (item.kind === 'photo') return item.photo?.note?.trim() || t('timeline.photoTitle')
  if (item.kind === 'care' && item.careLog) return t(`care.type.${item.careLog.type}`)
  if (item.kind === 'observation' && item.observation)
    return t(`observation.type.${item.observation.type}`)
  return ''
}

function itemDescription(
  item: TimelineItem,
  t: (key: string) => string,
): string {
  if (item.careLog) return item.careLog.notes?.trim() || ''
  if (item.observation) {
    const parts = [item.observation.description?.trim()]
    if (item.observation.severity)
      parts.push(t(`observation.severity.${item.observation.severity}`))
    if (item.observation.progress)
      parts.push(t(`observation.progress.${item.observation.progress}`))
    return parts.filter(Boolean).join(' · ')
  }
  return ''
}
