import { useEffect, useState } from 'react'
import type { Plant } from '../domain/types'
import { plantRepository } from '../repositories/plantRepository'

export interface PlantState {
  plant: Plant | null
  /** loading 完成且查无此植物（invalid id） */
  notFound: boolean
  loading: boolean
  error: Error | null
  /** Care Log / Relocation 等写操作后刷新（currentSpaceId 会变化） */
  reload: () => void
}

export function usePlant(plantId: string | undefined): PlantState {
  const [plant, setPlant] = useState<Plant | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!plantId) {
      setPlant(null)
      setNotFound(true)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setNotFound(false)
    plantRepository
      .getById(plantId)
      .then((found) => {
        if (cancelled) return
        if (found) setPlant(found)
        else setNotFound(true)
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

  return {
    plant,
    notFound,
    loading,
    error,
    reload: () => setVersion((v) => v + 1),
  }
}
