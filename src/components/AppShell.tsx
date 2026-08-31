import { Link, NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

/**
 * 极简应用壳：字标 + 植物入口 + 新增植物。
 * Editorial 基调：细线、留白、小写字距标签；无渐变、无仪表盘感。
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation()

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      <header className="border-b border-stone-200 bg-stone-50/90 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <Link to="/plants" className="group">
            <p className="text-[10px] uppercase tracking-[0.25em] text-stone-400">
              {t('app.tagline')}
            </p>
            <p className="mt-0.5 font-serif text-lg tracking-wide text-stone-800">
              Plant Archive
            </p>
          </Link>
          <nav className="flex items-center gap-5 text-sm">
            <NavLink
              to="/plants"
              className={({ isActive }) =>
                isActive ? 'text-stone-900 underline underline-offset-4' : 'text-stone-500 hover:text-stone-800'
              }
            >
              {t('nav.plants')}
            </NavLink>
            <NavLink
              to="/settings"
              className={({ isActive }) =>
                isActive ? 'text-stone-900 underline underline-offset-4' : 'text-stone-500 hover:text-stone-800'
              }
            >
              {t('nav.settings')}
            </NavLink>
            <Link
              to="/plants/new"
              className="rounded-full border border-stone-800 bg-stone-800 px-4 py-1.5 text-stone-50 transition-colors hover:bg-stone-700"
            >
              {t('nav.newPlant')}
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-6 py-10">{children}</main>
      <footer className="mx-auto max-w-4xl px-6 pb-10">
        <p className="border-t border-stone-200 pt-4 text-xs text-stone-400">
          {t('app.footer')}
        </p>
      </footer>
    </div>
  )
}
