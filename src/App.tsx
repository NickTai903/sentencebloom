import React, { useMemo, useState } from 'react';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppStateProvider, useAppState } from './context/AppStateContext';
import { AiCorrectionPage } from './pages/AiCorrectionPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { MistakeNotebookPage } from './pages/MistakeNotebookPage';
import { ReviewCalendarPage } from './pages/ReviewCalendarPage';
import { ReviewCenterPage } from './pages/ReviewCenterPage';
import { SentencePatternsPage } from './pages/SentencePatternsPage';
import { SettingsPage } from './pages/SettingsPage';
import { QuizCenterPage } from './pages/QuizCenterPage';
import { NavPageId } from './types/domain';

function SentenceBloomRouter() {
  const { authMode, data, isSyncing } = useAppState();
  const [activePage, setActivePage] = useState<NavPageId>('dashboard');
  const [correctionTab, setCorrectionTab] = useState<'upload' | 'cool-english' | 'gemini-import'>('upload');

  const dueCount = useMemo(() => {
    const nowMs = Date.now();
    return data.mistakes.filter((m) => Date.parse(m.next_review_at) <= nowMs).length;
  }, [data.mistakes]);

  const handleNavigate = (page: NavPageId, options?: { correctionTab?: string }) => {
    if (options?.correctionTab === 'cool-english') setCorrectionTab('cool-english');
    else if (options?.correctionTab === 'gemini-import') setCorrectionTab('gemini-import');
    else if (options?.correctionTab === 'upload') setCorrectionTab('upload');
    setActivePage(page);
    window.scrollTo({
      top: 0,
      behavior: data.settings.reduced_motion ? 'auto' : 'smooth',
    });
  };

  if (authMode === 'loading' || isSyncing) {
    return (
      <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="font-serif-display text-2xl font-semibold">SentenceBloom</div>
          <p className="text-sm text-[var(--muted-foreground)]">正在安全連線與載入您的學習資料庫...</p>
        </div>
      </div>
    );
  }

  if (authMode === 'unauthenticated') {
    return <LoginPage />;
  }

  return (
    <AppShell activePage={activePage} onNavigate={(p) => handleNavigate(p)} dueCount={dueCount}>
      {activePage === 'dashboard' && <DashboardPage onNavigate={handleNavigate} />}
      {activePage === 'ai-correction' && <AiCorrectionPage initialTab={correctionTab} />}
      {activePage === 'mistake-notebook' && <MistakeNotebookPage onNavigate={(p) => handleNavigate(p)} />}
      {activePage === 'review-center' && <ReviewCenterPage onNavigate={(p) => handleNavigate(p)} />}
      {activePage === 'quiz-center' && <QuizCenterPage onNavigate={(p) => handleNavigate(p)} />}
      {activePage === 'sentence-patterns' && <SentencePatternsPage />}
      {activePage === 'analytics' && <AnalyticsPage />}
      {activePage === 'review-calendar' && <ReviewCalendarPage />}
      {activePage === 'settings' && <SettingsPage />}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppStateProvider>
        <SentenceBloomRouter />
      </AppStateProvider>
    </ErrorBoundary>
  );
}
