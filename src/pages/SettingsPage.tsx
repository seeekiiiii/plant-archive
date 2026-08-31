import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useArchiveStats } from '../hooks/useArchiveStats'
import { exportArchive, type ExportResult } from '../services/exportService'
import { ExportBlockedError } from '../domain/exportTypes'

type Status = 'idle' | 'preparing' | 'ready' | 'error' | 'blocked'

const LAST_EXPORT_KEY = 'plant-archive:lastExportAt'

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function SettingsPage() {
  const { t } = useTranslation()
  const { stats } = useArchiveStats()
  const [status, setStatus] = useState<Status>('idle')
  const [errorMsg, setErrorMsg] = useState('')
  const [blockedIssues, setBlockedIssues] = useState<string[]>([])
  const [lastExportAt, setLastExportAt] = useState<string | null>(null)
  const runningRef = useRef(false)

  useEffect(() => {
    const stored = localStorage.getItem(LAST_EXPORT_KEY)
    if (stored) setLastExportAt(stored)
  }, [])

  async function handleExport() {
    // 防止连续点击触发并行导出（§13）
    if (runningRef.current) return
    runningRef.current = true
    setStatus('preparing')
    setErrorMsg('')
    setBlockedIssues([])
    try {
      const result: ExportResult = await exportArchive()
      triggerDownload(result.blob, result.filename)
      const stamp = result.manifest.exportedAt
      localStorage.setItem(LAST_EXPORT_KEY, stamp)
      setLastExportAt(stamp)
      setStatus('ready')
    } catch (err) {
      if (err instanceof ExportBlockedError) {
        setBlockedIssues(err.issues)
        setStatus('blocked')
      } else {
        setErrorMsg(err instanceof Error ? err.message : String(err))
        setStatus('error')
      }
    } finally {
      runningRef.current = false
    }
  }

  const busy = status === 'preparing'

  return (
    <div className="space-y-12">
      <header>
        <p className="text-[10px] uppercase tracking-[0.25em] text-stone-400">
          {t('nav.settings')}
        </p>
        <h1 className="mt-1 font-serif text-2xl text-stone-900">{t('settings.title')}</h1>
      </header>

      {/* Your Archive */}
      <section data-testid="archive-stats">
        <h2 className="font-serif text-lg text-stone-800">{t('settings.yourArchive')}</h2>
        <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label={t('settings.plants')} value={stats?.plants ?? 0} testId="stat-plants" />
          <Stat label={t('settings.careRecords')} value={stats?.careLogs ?? 0} testId="stat-care" />
          <Stat label={t('settings.observations')} value={stats?.observations ?? 0} testId="stat-obs" />
          <Stat label={t('settings.photos')} value={stats?.photos ?? 0} testId="stat-photos" />
        </dl>
        {(stats?.photos ?? 0) > 0 && (
          <p className="mt-3 text-xs text-stone-400" data-testid="approx-storage">
            {t('settings.approxStorage', { mb: ((stats?.photoBytes ?? 0) / (1024 * 1024)).toFixed(1) })}
          </p>
        )}
      </section>

      {/* Backup */}
      <section data-testid="backup-section" className="rounded-lg border border-stone-200 p-6">
        <h2 className="font-serif text-lg text-stone-800">{t('settings.backup')}</h2>
        <p className="mt-2 max-w-prose text-sm leading-relaxed text-stone-600">
          {t('settings.exportExplanation')}
        </p>

        <button
          type="button"
          data-testid="export-button"
          onClick={handleExport}
          disabled={busy}
          className="mt-5 rounded-full bg-stone-800 px-5 py-2 text-sm text-stone-50 transition-colors hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? t('settings.preparing') : t('settings.exportButton')}
        </button>

        {status === 'preparing' && (
          <p className="mt-3 text-sm text-stone-500" data-testid="export-status-preparing">
            {t('settings.preparing')}
          </p>
        )}
        {status === 'ready' && (
          <p className="mt-3 text-sm text-stone-700" data-testid="export-status-ready">
            {t('settings.ready')}
          </p>
        )}
        {status === 'error' && (
          <p className="mt-3 text-sm text-red-800" data-testid="export-status-error">
            {t('settings.failed')}
            {errorMsg ? `: ${errorMsg}` : ''}
          </p>
        )}
        {status === 'blocked' && (
          <div className="mt-3" data-testid="export-status-blocked">
            <p className="text-sm font-medium text-red-800">{t('settings.blockedTitle')}</p>
            <p className="mt-1 text-xs text-stone-500">{t('settings.blockedHint')}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-stone-600">
              {blockedIssues.map((issue, i) => (
                <li key={i}>{issue}</li>
              ))}
            </ul>
          </div>
        )}

        {lastExportAt && (
          <p className="mt-4 text-xs text-stone-400" data-testid="last-export">
            {t('settings.lastExport', { date: lastExportAt.slice(0, 10) })}
          </p>
        )}
        <p className="mt-3 text-xs text-stone-400">{t('settings.notUploadedHint')}</p>
      </section>
    </div>
  )
}

function Stat({ label, value, testId }: { label: string; value: number; testId: string }) {
  return (
    <div className="rounded-lg border border-stone-200 px-4 py-3">
      <dt className="text-[10px] uppercase tracking-[0.2em] text-stone-400">{label}</dt>
      <dd className="mt-1 font-serif text-2xl text-stone-900" data-testid={testId}>
        {value}
      </dd>
    </div>
  )
}
