import { useTranslation } from 'react-i18next'
import { useObjectUrl } from '../hooks/useObjectUrl'

/**
 * PhotoThumb（Phase 4 §2 / §16）：
 * 按需读 Blob → object URL 渲染 <img>；加载失败时回退占位（不破坏布局）。
 * 卸载时 revoke 由 useObjectUrl 负责。
 */
export function PhotoThumb({
  photoId,
  alt,
  className,
  imgClassName,
  testId,
}: {
  photoId: string | null | undefined
  alt?: string
  /** 外层容器 className（含尺寸） */
  className?: string
  /** img 元素 className */
  imgClassName?: string
  /** E2E 用 testid */
  testId?: string
}) {
  const { t } = useTranslation()
  const url = useObjectUrl(photoId)

  return (
    <div
      data-testid={testId}
      className={
        className ??
        'flex h-36 items-center justify-center overflow-hidden border-b border-stone-100 bg-stone-100/70'
      }
    >
      {url ? (
        <img
          src={url}
          alt={alt ?? t('photo.alt')}
          data-testid="photo-thumb-img"
          className={
            imgClassName ??
            'h-full w-full object-cover'
          }
        />
      ) : (
        <span className="text-2xl text-stone-300" aria-hidden="true">
          ❦
        </span>
      )}
    </div>
  )
}
