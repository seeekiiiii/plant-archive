import { useCallback, useEffect, useState } from 'react'
import type { CareLog } from '../domain/types'
import { careLogRepository } from '../repositories/careLogRepository'

export interface CareLogsState {
  /** 按完整 datetime 倒序（date desc、createdAt desc） */
  logs: CareLog[]
  loading: boolean
  error: Error | null
  reload: () => void
}

export function useCareLogs(plantId: string | undefined): CareLogsState {
  const [logs, setLogs] = useState<CareLog[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!plantId) {
      setLogs([])
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    careLogRepository
      .getByPlant(plantId)
      .then((list) => {
        if (cancelled) return
        setLogs(
          [...list].sort(
            (a, b) =>
              b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
          ),
        )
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
  return { logs, loading, error, reload }
}
