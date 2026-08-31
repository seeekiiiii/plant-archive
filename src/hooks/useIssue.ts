import { useCallback, useEffect, useState } from 'react'
import type { Observation } from '../domain/types'
import type { IssueAggregate } from '../domain/issueQueries'
import { DomainError } from '../domain/errors'
import { observationService } from '../services/observationService'

export interface IssueState {
  /** 聚合视图；invalid issueId / 跨 Plant → null + notFound */
  aggregate: IssueAggregate | null
  /** 正序（Follow-up History 按时间正序，§8） */
  observations: Observation[]
  loading: boolean
  notFound: boolean
  error: Error | null
  reload: () => void
}

export function useIssue(
  plantId: string | undefined,
  issueId: string | undefined,
): IssueState {
  const [aggregate, setAggregate] = useState<IssueAggregate | null>(null)
  const [observations, setObservations] = useState<Observation[]>([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!plantId || !issueId) {
      setAggregate(null)
      setObservations([])
      setNotFound(true)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setNotFound(false)
    setError(null)
    observationService
      .getIssueAggregate(plantId, issueId)
      .then((agg) => {
        if (cancelled) return
        setAggregate(agg)
        setObservations(agg.observations)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        if (err instanceof DomainError && err.code === 'ISSUE_NOT_FOUND') {
          setNotFound(true)
        } else {
          setError(err instanceof Error ? err : new Error(String(err)))
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [plantId, issueId, version])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  return { aggregate, observations, loading, notFound, error, reload }
}
