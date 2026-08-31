import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { PlantListPage } from './pages/PlantListPage'
import { PlantCreatePage } from './pages/PlantCreatePage'
import { PlantDetailPage } from './pages/PlantDetailPage'
import { PlantEditPage } from './pages/PlantEditPage'
import { IssueDetailPage } from './pages/IssueDetailPage'
import { SettingsPage } from './pages/SettingsPage'

export default function App() {
  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<Navigate to="/plants" replace />} />
        <Route path="/plants" element={<PlantListPage />} />
        <Route path="/plants/new" element={<PlantCreatePage />} />
        <Route path="/plants/:plantId" element={<PlantDetailPage />} />
        <Route path="/plants/:plantId/edit" element={<PlantEditPage />} />
        <Route
          path="/plants/:plantId/issues/:issueId"
          element={<IssueDetailPage />}
        />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/plants" replace />} />
      </Routes>
    </AppShell>
  )
}
