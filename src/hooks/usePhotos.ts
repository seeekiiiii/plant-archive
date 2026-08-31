import { useCallback, useEffect, useState } from 'react'
import type { Photo } from '../domain/types'
import { photoRepository } from '../repositories/photoRepository'

export interface PhotosState {
  /** 仅元数据（不含 Blob），按 date desc 排序 */
  photos: Photo[]
  loading: boolean
  error: Error | null
  reload: () => void
}

export function usePhotos(plantId: string | undefined): PhotosState {
  const [photos, setPhotos] = useState<Photo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!plantId) {
      setPhotos([])
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    photoRepository
      .getByPlant(plantId)
      .then((list) => {
        if (cancelled) return
        setPhotos(list)
        setError(null)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err : new Error(String(err)))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [plantId, version])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  return { photos, loading, error, reload }
}
