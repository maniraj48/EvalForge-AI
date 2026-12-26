import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ThemeProvider } from './contexts/ThemeContext';
import { WorkspaceProvider } from './contexts/WorkspaceContext';
import { AboutPage } from './pages/AboutPage';
import { BatchSuitePage } from './pages/BatchSuitePage';
import { DocumentEvaluationPage } from './pages/DocumentEvaluationPage';
import { ExperimentsPage } from './pages/ExperimentsPage';
import { HistoryPage } from './pages/HistoryPage';
import { HowItWorksPage } from './pages/HowItWorksPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { LiveComparisonPage } from './pages/LiveComparisonPage';
import { OverviewPage } from './pages/OverviewPage';
import { ProvidersPage } from './pages/ProvidersPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';

export default function App() {
  return (
    <ThemeProvider>
      <WorkspaceProvider>
        <BrowserRouter>
          <Layout>
            <Routes>
              <Route path="/" element={<OverviewPage />} />
              <Route path="/compare" element={<LiveComparisonPage />} />
              <Route path="/batch" element={<BatchSuitePage />} />
              <Route path="/documents" element={<DocumentEvaluationPage />} />
              <Route path="/leaderboard" element={<LeaderboardPage />} />
              <Route path="/experiments" element={<ExperimentsPage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/providers" element={<ProvidersPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/how-it-works" element={<HowItWorksPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Layout>
        </BrowserRouter>
      </WorkspaceProvider>
    </ThemeProvider>
  );
}
