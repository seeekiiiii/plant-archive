import { useTranslation } from 'react-i18next'

/**
 * 右侧抽屉：高频记录动作（Water Details / Log Care）不进路由，
 * 打开快、随手关。Esc 关闭，遮罩点击关闭。
 */
export function Sheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean
  title: string
  onClose: () => void
  children: React.ReactNode
}) {
  const { t } = useTranslation()

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-stone-900/25"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
    >
      <div
        className="h-full w-full max-w-lg overflow-y-auto border-l border-stone-200 bg-stone-50 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 flex items-center justify-between border-b border-stone-200 bg-stone-50/95 px-8 py-5 backdrop-blur">
          <h2 className="font-serif text-lg text-stone-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="rounded-full border border-stone-300 px-3 py-1 text-xs text-stone-500 hover:border-stone-500 hover:text-stone-800"
          >
            {t('common.close')}
          </button>
        </div>
        <div className="px-8 py-6">{children}</div>
      </div>
    </div>
  )
}
