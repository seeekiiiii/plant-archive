import { useEffect, useState } from 'react'
import { getStats, type ArchiveStats } from '../services/archiveService'

/**
 * 档案统计的薄页面数据接口（Phase 5.1）。
 * SettingsPage 通过本 hook 获取计数与近似照片体积，不直接接触任何 Repository。
 */
export function useArchiveStats(): { stats: ArchiveStats | null; loading: boolean } {
  const [stats, setStats] = useState<ArchiveStats | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    getStats()
      .then((s) => {
        if (!active) return
        setStats(s)
        setLoading(false)
      })
      .catch(() => {
        if (!active) return
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  return { stats, loading }
}
