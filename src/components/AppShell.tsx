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
} from 'lucide-react';
import { GlassButton } from '@/components/liquid-glass';
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog';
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
      <header className="md:hidden sticky top-0 z-30 pt-safe bg-[var(--sidebar)] border-b border-[var(--sidebar-border)] px-4 h-14 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="min-h-11 inline-flex items-center font-serif-display text-lg font-semibold tracking-tight whitespace-nowrap shrink-0 cursor-pointer"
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
          <GlassButton
            material="tinted"
            onClick={toggleTheme}
            aria-label={isDark ? '切換為淺色模式' : '切換為深色模式'}
            className="w-10 !px-0 bg-[var(--secondary)] text-[var(--foreground)]"
            icon={isDark ? <Sun /> : <Moon />}
          />
        </div>
      </header>

      {/* Main Content */}
      <main className="app-main flex-1 min-w-0 pb-24 md:pb-10">
        {!isOnline && (
          <div className="mx-4 mt-4 md:mx-8 px-4 py-2.5 rounded-xl bg-[var(--card)] border border-[var(--border)] text-xs flex items-center gap-2 text-[var(--muted-foreground)]">
            <WifiOff className="w-4 h-4 text-[var(--destructive)] shrink-0" />
            目前處於離線狀態，仍可瀏覽已快取的筆記。AI 批改需要網路。
          </div>
        )}
        <div className="max-w-6xl mx-auto px-4 py-5 sm:px-6 md:px-8 md:py-8">
          {children}
        </div>
      </main>

      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)] bg-[var(--sidebar)] pb-safe md:hidden"
        aria-label="行動端底部導覽列"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 gap-2 px-3 py-2">
          {[
            { id: 'dashboard' as NavPageId, label: '首頁', icon: Home },
            { id: 'ai-correction' as NavPageId, label: 'AI 批改', icon: Sparkles },
            { id: 'review-center' as NavPageId, label: '複習', icon: RefreshCw },
            { id: 'quiz-center' as NavPageId, label: '測驗', icon: FileCheck2 },
          ].map(({ id, label, icon: Icon }) => {
            const active = activePage === id;
            return (
              <GlassButton
                key={id}
                size="lg"
                material="tinted"
                onClick={() => onNavigate(id)}
                aria-current={active ? 'page' : undefined}
                className={`min-w-0 !px-0 ${active ? 'bg-[var(--sidebar-primary)] text-[var(--sidebar-primary-foreground)]' : 'bg-[var(--card)] text-[var(--muted-foreground)]'}`}
              >
                <span className="flex flex-col items-center gap-0.5 text-[11px] leading-none">
                  <Icon aria-hidden="true" />
                  {label}
                </span>
              </GlassButton>
            );
          })}
          <GlassButton
            size="lg"
            material="tinted"
            onClick={() => setMobileMenuOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={mobileMenuOpen}
            className="min-w-0 !px-0 bg-[var(--card)] text-[var(--muted-foreground)]"
          >
            <span className="flex flex-col items-center gap-0.5 text-[11px] leading-none">
              <Menu aria-hidden="true" />
              更多
            </span>
          </GlassButton>
        </div>
      </nav>

      <GlassDialog open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <GlassDialogContent className="max-h-[85dvh] overflow-y-auto">
          <GlassDialogTitle>完整學習模組</GlassDialogTitle>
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
          <GlassDialogFooter>
            <GlassDialogClose>關閉選單</GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      <GlassDialog open={iosGuideOpen} onOpenChange={setIosGuideOpen}>
        <GlassDialogContent>
          <GlassDialogTitle>加入手機主畫面</GlassDialogTitle>
          <GlassDialogDescription>
            請點擊瀏覽器工具列的「分享」或「選單」，選擇「加入主畫面」即可全螢幕開啟 SentenceBloom。
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose variant="solid">知道了</GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </div>
  );
};
