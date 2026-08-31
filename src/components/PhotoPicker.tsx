import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { photoService } from '../services/photoService'
import { PhotoThumb } from './PhotoThumb'

/**
 * PhotoPicker（Phase 4 §5 / §6）：
 * - 选择文件 → photoService.createPhoto（HEIC 明确报错）→ 追加到 value
 * - 已选照片显示缩略图；× 仅解除关联（Remove relation ≠ 删除 Photo）
 * - 允许多文件 / 多次追加；同一 Photo 可被多上下文引用（§6）
 */
export function PhotoPicker({
  plantId,
  value,
  onChange,
  max,
  testId,
}: {
  plantId: string
  /** 当前选中的 photoIds */
  value: string[]
  onChange: (ids: string[]) => void
  /** 可选上限（不传不限） */
  max?: number
  testId?: string
}) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const remaining = max === undefined ? Infinity : max - value.length

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return
    setUploading(true)
    setError(null)
    const picked = Array.from(files).slice(0, Math.max(0, remaining))
    const newIds: string[] = []
    try {
      for (const file of picked) {
        try {
          const id = await photoService.createPhoto({
            plantId,
            blob: file,
            originalFileName: file.name,
            type: 'growth',
          })
          newIds.push(id)
        } catch (err) {
          // HEIC / 不支持格式：明确报错，跳过该文件，不中断其它文件
          const code =
            err instanceof Error ? (err as Error & { code?: string }).code : ''
          if (code === 'HEIC_NOT_SUPPORTED') {
            setError(t('photo.error.heic'))
          } else if (code === 'UNSUPPORTED_IMAGE_FORMAT') {
            setError(t('photo.error.unsupported'))
          } else {
            setError(t('photo.error.uploadFailed'))
          }
        }
      }
      if (newIds.length > 0) onChange([...value, ...newIds])
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  function remove(id: string) {
    onChange(value.filter((v) => v !== id))
  }

  return (
    <div data-testid={testId}>
      <div className="flex flex-wrap gap-3">
        {value.map((id) => (
          <div key={id} className="relative">
            <PhotoThumb
              photoId={id}
              alt={t('photo.alt')}
              className="h-20 w-20 overflow-hidden rounded-md border border-stone-200 bg-stone-100"
              imgClassName="h-full w-full object-cover"
            />
            <button
              type="button"
              onClick={() => remove(id)}
              aria-label={t('photo.removeFromSelection')}
              className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-stone-800 text-[10px] text-stone-50 shadow hover:bg-red-800"
            >
              ✕
            </button>
          </div>
        ))}
        {remaining > 0 && (
          <button
            type="button"
            data-testid="photo-picker-add"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="flex h-20 w-20 items-center justify-center rounded-md border border-dashed border-stone-300 text-stone-400 transition-colors hover:border-stone-500 hover:text-stone-700 disabled:opacity-50"
          >
            {uploading ? t('photo.uploading') : '+'}
          </button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        data-testid="photo-picker-input"
        onChange={(e) => handleFiles(e.target.files)}
      />
      {error && (
        <p className="mt-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          {error}
        </p>
      )}
    </div>
  )
}
