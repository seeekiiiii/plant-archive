import { useEffect, useMemo, useState } from 'react'
import { photoRepository } from '../repositories/photoRepository'

/**
 * 对象 URL 生命周期（Phase 4 §2 / §16）：
 * - 按需读取 Blob → createObjectURL，绝不把 blob: URL 写进 IndexedDB
 * - 图片变化 / 组件卸载时 revoke，防止内存泄漏
 * - 只读取当前 UI 需要的 Blob，不整批加载
 */

/** 单张：按需读 Blob → object URL；失败返回 null（与未加载区分不了，需要时用 onError） */
export function useObjectUrl(
  photoId: string | null | undefined,
  enabled = true,
): string | null {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!photoId || !enabled) {
      setUrl(null)
      return
    }
    let cancelled = false
    let created: string | null = null
    setUrl(null)
    photoRepository
      .getBlob(photoId)
      .then((blob) => {
        if (cancelled || !blob) return
        created = URL.createObjectURL(blob)
        if (!cancelled) setUrl(created)
      })
      .catch(() => {
        // 读失败：保持 null（调用方用 fallback 展示）
      })
    return () => {
      cancelled = true
      if (created) URL.revokeObjectURL(created)
    }
  }, [photoId, enabled])

  return url
}

/**
 * 批量：为一批 photoId 建 object URL，返回 Map（只含成功的）。
 * 列表封面 / Timeline 只传当前 UI 需要的 id（§16 性能边界）。
 * 依赖变化或卸载时统一 revoke。
 */
export function useObjectUrls(
  photoIds: readonly (string | null | undefined)[],
): Map<string, string> {
  const [urls, setUrls] = useState<Map<string, string>>(new Map())

  // 稳定化依赖：仅当 id 集合实际变化时才重建 object URL
  const idsKey = useMemo(() => JSON.stringify(photoIds), [photoIds])
  const ids = useMemo(
    () => [...new Set(photoIds.filter((id): id is string => !!id))],
    [idsKey], // eslint-disable-line react-hooks/exhaustive-deps
  )

  useEffect(() => {
    const created: string[] = []
    let cancelled = false

    async function load() {
      const blobs = await photoRepository.getBlobsByIds(ids)
      if (cancelled) return
      const next = new Map<string, string>()
      blobs.forEach((row, i) => {
        if (row?.blob) {
          const photoId = ids[i]
          if (photoId === undefined) return
          const url = URL.createObjectURL(row.blob)
          created.push(url)
          next.set(photoId, url)
        }
      })
      if (!cancelled) setUrls(next)
    }
    void load()

    return () => {
      cancelled = true
      created.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [ids])

  return urls
}
