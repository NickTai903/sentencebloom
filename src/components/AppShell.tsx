import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Calendar,
  Download,
  FileCheck2,
  Home,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Settings,
  Sparkles,
  Sun,
  WifiOff,
  X,
} from 'lucide-react';
import { NavPageId } from '../types/domain';
import { useAppState } from '../context/AppStateContext';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface AppShellProps {
  activePage: NavPageId;
  onNavigate: (page: NavPageId) => void;
  dueCount: number;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ id: NavPageId; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'dashboard', label: '首頁總覽', icon: Home },
  { id: 'ai-correction', label: 'AI 批改中心', icon: Sparkles },
  { id: 'mistake-notebook', label: '錯誤筆記', icon: BookOpen },
  { id: 'review-center', label: '複習中心', icon: RefreshCw },
  { id: 'quiz-center', label: '測驗中心', icon: FileCheck2 },
  { id: 'sentence-patterns', label: '新句型應用', icon: BookOpen },
  { id: 'analytics', label: '學習分析', icon: BarChart3 },
  { id: 'review-calendar', label: '複習日曆', icon: Calendar },
  { id: 'settings', label: '系統設定', icon: Settings },
];

export const AppShell: React.FC<AppShellProps> = ({
  activePage,
  onNavigate,
  dueCount,
  children,
}) => {
  const { authMode, firebaseUser, data, updateSettings, logout } = useAppState();
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  const isDark = data.settings.theme_mode === 'dark';

  const toggleTheme = () => {
    void updateSettings({ theme_mode: isDark ? 'light' : 'dark' });
  };

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 lg:w-72 md:flex-col md:sticky md:top-0 md:h-screen bg-[var(--sidebar)] border-r border-[var(--sidebar-border)] shrink-0">
        <div className="px-6 pt-7 pb-5 border-b border-[var(--sidebar-border)]">
          <div className="font-serif-display text-2xl font-semibold tracking-tight text-[var(--sidebar-foreground)]">
            SentenceBloom
          </div>
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">
            學測英文翻譯與作文複習室
          </p>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="主導覽選單">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[var(--sidebar-primary)] text-[var(--sidebar-primary-foreground)]'
                    : 'text-[var(--sidebar-foreground)] hover:bg-[var(--sidebar-accent)]'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'review-center' && dueCount > 0 && (
                  <span
                    className={`font-mono-data text-xs px-1.5 py-0.5 rounded-md ${
                      active
                        ? 'bg-[var(--primary-foreground)]/20 text-[var(--primary-foreground)]'
                        : 'bg-[var(--destructive)]/15 text-[var(--destructive)]'
                    }`}
                  >
                    {dueCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[var(--sidebar-border)] space-y-2.5">
          {!isInstalled && (isInstallable || isIOS) && (
            <button
              type="button"
              onClick={() => (isInstallable ? void install() : setIosGuideOpen(true))}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium bg-[var(--card)] border border-[var(--border)] hover:bg-[var(--accent)] transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              安裝至手機/桌面主畫面
            </button>
          )}

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? '切換為淺色模式' : '切換為深色模式'}
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium bg-[var(--card)] border border-[var(--border)] hover:bg-[var(--accent)] transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              {isDark ? '淺色模式' : '深色模式'}
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              aria-label="登出帳號"
              className="p-2 rounded-xl bg-[var(--card)] border border-[var(--border)] hover:bg-[var(--accent)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
              title="登出"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>

          <div className="px-1 text-xs text-[var(--muted-foreground)] truncate">
            {authMode === 'firebase'
              ? firebaseUser?.email || firebaseUser?.displayName || 'Google 已驗證帳號'
              : '本機預覽模式 (Local Sandbox)'}
          </div>
        </div>
      </aside>

      {/* Mobile Top App Bar */}
      <header className="md:hidden sticky top-0 z-30 pt-safe bg-[var(--sidebar)]/95 backdrop-blur-md border-b border-[var(--sidebar-border)] px-4 h-14 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="min-h-[44px] inline-flex items-center font-serif-display text-lg font-semibold tracking-tight whitespace-nowrap shrink-0 cursor-pointer"
        >
          SentenceBloom
        </button>
        <div className="flex items-center gap-2 shrink-0">
          {!isOnline && (
            <span className="inline-flex items-center gap-1 text-xs text-[var(--destructive)]">
              <WifiOff className="w-3.5 h-3.5" />
              離線
            </span>
          )}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? '切換為淺色模式' : '切換為深色模式'}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-[var(--card)] border border-[var(--border)] cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="開啟完整功能選單"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-[var(--card)] border border-[var(--border)] cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-w-0 pb-28 md:pb-10">
        {!isOnline && (
          <div className="mx-4 mt-4 md:mx-8 px-4 py-2.5 rounded-xl bg-[var(--card)] border border-[var(--border)] text-xs flex items-center gap-2 text-[var(--muted-foreground)]">
            <WifiOff className="w-4 h-4 text-[var(--destructive)] shrink-0" />
            目前處於離線狀態，已快取的筆記與本機複習仍可正常瀏覽與作答。
          </div>
        )}
        <div className="max-w-6xl mx-auto px-4 py-5 sm:px-6 md:px-8 md:py-8">
          {children}
        </div>
      </main>

      {/* Mobile Material 3 Bottom Navigation Bar */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--sidebar)]/95 backdrop-blur-md border-t border-[var(--sidebar-border)] pb-safe"
        aria-label="行動端底部導覽列"
      >
        <div className="grid grid-cols-5 h-16 items-center px-1">
          {[
            { id: 'dashboard' as NavPageId, label: '首頁', icon: Home },
            { id: 'ai-correction' as NavPageId, label: 'AI 批改', icon: Sparkles },
            { id: 'review-center' as NavPageId, label: '複習', icon: RefreshCw },
            { id: 'quiz-center' as NavPageId, label: '測驗', icon: FileCheck2 },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activePage === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onNavigate(tab.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl cursor-pointer transition-colors ${
                  active ? 'text-[var(--foreground)] font-semibold' : 'text-[var(--muted-foreground)]'
                }`}
              >
                <div
                  className={`px-3 py-1 rounded-full transition-colors ${
                    active ? 'bg-[var(--secondary)]' : ''
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <span className="text-[11px] leading-none whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl text-[var(--muted-foreground)] cursor-pointer"
          >
            <div className="px-3 py-1">
              <Menu className="w-4 h-4" />
            </div>
            <span className="text-[11px] leading-none whitespace-nowrap">更多</span>
          </button>
        </div>
      </nav>

      {/* Mobile Drawer / Sheet for Secondary Pages */}
      {mobileMenuOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-full bg-[var(--card)] border-t border-[var(--border)] rounded-t-3xl p-5 pb-safe space-y-4 max-h-[82vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-serif-display text-lg font-semibold">完整學習模組</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="關閉選單"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-[var(--secondary)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`min-h-[48px] flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium border cursor-pointer text-left ${
                      active
                        ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-transparent'
                        : 'bg-[var(--background)] text-[var(--foreground)] border-[var(--border)]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
            {!isInstalled && (isInstallable || isIOS) && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (isInstallable) void install();
                  else setIosGuideOpen(true);
                }}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-[var(--secondary)] text-sm font-medium cursor-pointer"
              >
                <Download className="w-4 h-4" />
                安裝 SentenceBloom 至主畫面
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                void logout();
              }}
              className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-[var(--border)] text-sm text-[var(--muted-foreground)] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              登出目前階段
            </button>
          </div>
        </div>
      )}

      {iosGuideOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setIosGuideOpen(false)}
        >
          <div
            className="max-w-sm w-full bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold">加入手機主畫面</h3>
            <p className="text-sm text-[var(--muted-foreground)] leading-relaxed">
              請點擊瀏覽器工具列的「分享」或「選單」，選擇「加入主畫面」即可像原生 App 一樣全螢幕開啟 SentenceBloom。
            </p>
            <button
              type="button"
              onClick={() => setIosGuideOpen(false)}
              className="w-full py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-medium cursor-pointer"
            >
              知道了
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
