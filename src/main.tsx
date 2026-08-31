import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import './index.css'
import './i18n'
import { ensureSeeded } from './db/seed'

/**
 * 首次加载竞态修复：seed 是异步的，必须先等库就绪再 render，
 * 否则 StatusPage 的 useEffect 可能读到空库。
 * ensureSeeded 幂等，StrictMode 双调用无副作用。
 */
async function bootstrap(): Promise<void> {
  await ensureSeeded()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </StrictMode>,
  )
}

void bootstrap().catch((err) => {
  console.error('[plant-archive] bootstrap failed:', err)
})
