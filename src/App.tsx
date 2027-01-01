import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ServerWakeBanner } from './components/ServerWakeBanner';
import { ThemeProvider } from './contexts/ThemeContext';
import { WorkspaceProvider } from './contexts/WorkspaceContext';

// Route pages are code-split so the first load only ships the shell plus the
// page being visited (heavy deps like recharts/jspdf load on demand).
const OverviewPage = lazy(() =>
  import('./pages/OverviewPage').then((m) => ({ default: m.OverviewPage }))
);
const LiveComparisonPage = lazy(() =>
  import('./pages/LiveComparisonPage').then((m) => ({ default: m.LiveComparisonPage }))
);
const BatchSuitePage = lazy(() =>
  import('./pages/BatchSuitePage').then((m) => ({ default: m.BatchSuitePage }))
);
const DocumentEvaluationPage = lazy(() =>
  import('./pages/DocumentEvaluationPage').then((m) => ({ default: m.DocumentEvaluationPage }))
);
const LeaderboardPage = lazy(() =>
  import('./pages/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage }))
);
const ExperimentsPage = lazy(() =>
  import('./pages/ExperimentsPage').then((m) => ({ default: m.ExperimentsPage }))
);
const HistoryPage = lazy(() =>
  import('./pages/HistoryPage').then((m) => ({ default: m.HistoryPage }))
);
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const ProvidersPage = lazy(() =>
  import('./pages/ProvidersPage').then((m) => ({ default: m.ProvidersPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const HowItWorksPage = lazy(() =>
  import('./pages/HowItWorksPage').then((m) => ({ default: m.HowItWorksPage }))
);
const AboutPage = lazy(() => import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })));

// After first paint, quietly prefetch the other route chunks while the
// browser is idle so page-to-page navigation feels instant. Assets are
// served with immutable cache headers, so this is a one-time cost.
if (typeof window !== 'undefined') {
  const prefetchRoutes = () => {
    void import('./pages/LiveComparisonPage');
    void import('./pages/BatchSuitePage');
    void import('./pages/DocumentEvaluationPage');
    void import('./pages/LeaderboardPage');
    void import('./pages/ExperimentsPage');
    void import('./pages/HistoryPage');
    void import('./pages/ReportsPage');
    void import('./pages/ProvidersPage');
    void import('./pages/SettingsPage');
    void import('./pages/HowItWorksPage');
    void import('./pages/AboutPage');
  };
  const idleWindow = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (idleWindow.requestIdleCallback) {
    idleWindow.requestIdleCallback(prefetchRoutes, { timeout: 4000 });
  } else {
    window.setTimeout(prefetchRoutes, 2500);
  }
}

function PageFallback() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading page">
      <div
        className="h-7 w-56 animate-pulse rounded-md"
        style={{ backgroundColor: 'var(--ef-surface-muted)' }}
      />
      <div
        className="h-40 animate-pulse rounded-2xl border"
        style={{ backgroundColor: 'var(--ef-surface-muted)', borderColor: 'var(--ef-line)' }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <WorkspaceProvider>
        <BrowserRouter>
          <ServerWakeBanner />
          <Layout>
            <Suspense fallback={<PageFallback />}>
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
            </Suspense>
          </Layout>
        </BrowserRouter>
      </WorkspaceProvider>
    </ThemeProvider>
  );
}
