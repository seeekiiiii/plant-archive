import { useCallback, useEffect, useState } from 'react'
import { activeIssueAggregates, type IssueAggregate } from '../domain/issueQueries'
import { observationRepository } from '../repositories/observationRepository'

export interface ActiveIssuesState {
  /** status !== resolved 的 issue 聚合，最近更新在前 */
  issues: IssueAggregate[]
  loading: boolean
  error: Error | null
  reload: () => void
}

export function useActiveIssues(plantId: string | undefined): ActiveIssuesState {
  const [issues, setIssues] = useState<IssueAggregate[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!plantId) {
      setIssues([])
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    observationRepository
      .getByPlant(plantId)
      .then((list) => {
        if (cancelled) return
        setIssues(activeIssueAggregates(list))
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
  return { issues, loading, error, reload }
}
