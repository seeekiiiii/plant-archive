import { useCallback, useEffect, useState } from 'react'
import type { Observation } from '../domain/types'
import { byDateDesc } from '../domain/issueQueries'
import { observationRepository } from '../repositories/observationRepository'

export interface ObservationsState {
  /** 按完整 datetime 倒序（date desc、createdAt desc） */
  observations: Observation[]
  loading: boolean
  error: Error | null
  reload: () => void
}

export function useObservations(plantId: string | undefined): ObservationsState {
  const [observations, setObservations] = useState<Observation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!plantId) {
      setObservations([])
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    observationRepository
      .getByPlant(plantId)
      .then((list) => {
        if (cancelled) return
        setObservations([...list].sort(byDateDesc))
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
  return { observations, loading, error, reload }
}
