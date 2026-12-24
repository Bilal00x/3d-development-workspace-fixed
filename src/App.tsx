import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { PrefsProvider } from './contexts/PrefsContext';
import { ToastProvider } from './contexts/ToastContext';
import ProtectedRoute from './components/ProtectedRoute';
import AppShell from './components/layout/AppShell';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import ProjectWorkspace from './pages/ProjectWorkspace';
import SceneEditorPage from './pages/SceneEditorPage';
import AssetsPage from './pages/AssetsPage';
import TimelinePage from './pages/TimelinePage';
import ScriptsPage from './pages/ScriptsPage';
import ExportPage from './pages/ExportPage';
import VersionsPage from './pages/VersionsPage';
import TeamPage from './pages/TeamPage';
import CommentsPage from './pages/CommentsPage';
import AnalyticsPage from './pages/AnalyticsPage';
import GalleryPage from './pages/GalleryPage';
import DocsPage from './pages/DocsPage';
import MarketplacePage from './pages/MarketplacePage';
import SettingsPage from './pages/SettingsPage';

/**
 * Application root: providers + routing.
 * Every page except the login screen requires an authenticated session.
 */
export default function App() {
  return (
    <PrefsProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route
                element={
                  <ProtectedRoute>
                    <AppShell />
                  </ProtectedRoute>
                }
              >
                <Route path="/" element={<Dashboard />} />
                <Route path="/project/:id" element={<ProjectWorkspace />}>
                  <Route index element={<SceneEditorPage />} />
                  <Route path="assets" element={<AssetsPage />} />
                  <Route path="timeline" element={<TimelinePage />} />
                  <Route path="scripts" element={<ScriptsPage />} />
                  <Route path="export" element={<ExportPage />} />
                  <Route path="versions" element={<VersionsPage />} />
                  <Route path="team" element={<TeamPage />} />
                  <Route path="comments" element={<CommentsPage />} />
                  <Route path="analytics" element={<AnalyticsPage />} />
                </Route>
                <Route path="/gallery" element={<GalleryPage />} />
                <Route path="/docs" element={<DocsPage />} />
                <Route path="/marketplace" element={<MarketplacePage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </PrefsProvider>
  );
}
