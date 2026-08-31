import { useEffect, useState } from 'react'
import type { Plant } from '../domain/types'
import { plantRepository } from '../repositories/plantRepository'

export interface PlantsState {
  plants: Plant[]
  loading: boolean
  error: Error | null
  /** 筛选/排序在组件层用纯函数（plantQueries）完成，此处只负责取数 */
  reload: () => void
}

export function usePlants(): PlantsState {
  const [plants, setPlants] = useState<Plant[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    plantRepository
      .getAll()
      .then((list) => {
        if (!cancelled) {
          setPlants(list)
          setError(null)
        }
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
  }, [version])

  return { plants, loading, error, reload: () => setVersion((v) => v + 1) }
}
