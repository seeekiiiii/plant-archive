import { useTranslation } from 'react-i18next'

/**
 * 二次确认对话框：用于删除等不可逆操作。
 * 克制表达：说明影响 + 明确后果，不使用恐吓式设计。
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  busy = false,
  children,
}: {
  open: boolean
  title: string
  description: React.ReactNode
  confirmLabel: string
  cancelLabel: string
  onConfirm: () => void
  onCancel: () => void
  busy?: boolean
  /** 附加内容（如删除前的引用摘要） */
  children?: React.ReactNode
}) {
  const { t } = useTranslation()
  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/30 p-6"
      role="alertdialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-md rounded-lg border border-stone-200 bg-stone-50 p-6 shadow-sm">
        <h2 className="font-serif text-lg text-stone-900">{title}</h2>
        <div className="mt-2 text-sm leading-relaxed text-stone-600">
          {description}
        </div>
        {children}
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-full border border-stone-300 px-4 py-1.5 text-sm text-stone-600 hover:border-stone-500 hover:text-stone-800 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="rounded-full border border-stone-800 bg-stone-800 px-4 py-1.5 text-sm text-stone-50 hover:bg-stone-700 disabled:opacity-50"
          >
            {busy ? t('common.working') : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
