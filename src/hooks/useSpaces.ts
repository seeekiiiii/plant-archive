import { useEffect, useState } from 'react'
import type { Space } from '../domain/types'
import { spaceRepository } from '../repositories/spaceRepository'

export interface SpacesState {
  spaces: Space[]
  spacesById: Map<string, Space>
  loading: boolean
  error: Error | null
}

export function useSpaces(): SpacesState {
  const [spaces, setSpaces] = useState<Space[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)

  useEffect(() => {
    let cancelled = false
    spaceRepository
      .getAll()
      .then((list) => {
        if (!cancelled) setSpaces(list)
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
  }, [])

  return { spaces, spacesById: new Map(spaces.map((s) => [s.id, s])), loading, error }
}
