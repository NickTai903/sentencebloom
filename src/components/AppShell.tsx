import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpenCheck,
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
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassTabs } from '@/components/liquid-glass';
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog';
import { GlassMenu, GlassMenuContent, GlassMenuItem, GlassMenuSeparator, GlassMenuTrigger } from '@/components/liquid-glass/glass-menu';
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
  { id: 'sentence-patterns', label: '新句型應用', icon: BookOpenCheck },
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
  const [navHidden, setNavHidden] = useState(false);
  useEffect(() => {
    let lastY = Math.max(0, window.scrollY);
    const onScroll = () => {
      const nextY = Math.max(0, window.scrollY);
      if (nextY <= 48 || nextY < lastY - 10) setNavHidden(false);
      else if (nextY > lastY + 10) setNavHidden(true);
      else return;
      lastY = nextY;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => setNavHidden(false), [activePage]);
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
              <GlassButton size="md" material="tinted"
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
              </GlassButton>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[var(--sidebar-border)] space-y-2.5">
          {!isInstalled && (isInstallable || isIOS) && (
            <GlassButton size="md" material="tinted"
              type="button"
              onClick={() => (isInstallable ? void install() : setIosGuideOpen(true))}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium bg-[var(--card)] border border-[var(--border)] hover:bg-[var(--accent)] transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              安裝至手機/桌面主畫面
            </GlassButton>
          )}

          <GlassButtonGroup aria-label="外觀與帳號" size="md">
            <GlassButtonGroupItem onClick={toggleTheme} aria-label={isDark ? '切換淺色模式' : '切換深色模式'}>
              {isDark ? <Sun /> : <Moon />}
            </GlassButtonGroupItem>
            <GlassButtonGroupItem onClick={() => void logout()} aria-label="登出帳號"><LogOut /></GlassButtonGroupItem>
          </GlassButtonGroup>
          <div className="px-1 text-xs text-[var(--muted-foreground)] truncate">
            {authMode === 'firebase'
              ? firebaseUser?.email || firebaseUser?.displayName || 'Google 已驗證帳號'
              : '本機預覽模式 (Local Sandbox)'}
          </div>
        </div>
      </aside>

      {/* Mobile Top App Bar */}
      <header className="md:hidden sticky top-0 z-30 pt-safe bg-[var(--sidebar)] border-b border-[var(--sidebar-border)] px-4 h-14 flex items-center justify-between gap-3">
        <GlassButton size="md" material="tinted"
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="min-h-11 inline-flex items-center font-serif-display text-lg font-semibold tracking-tight whitespace-nowrap shrink-0 cursor-pointer"
        >
          SentenceBloom
        </GlassButton>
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
        className={`mobile-glass-nav fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-safe md:hidden transition-transform duration-300 motion-reduce:transition-none has-[:focus-visible]:translate-y-0 ${navHidden && !mobileMenuOpen ? 'translate-y-[130%]' : ''}`}
        aria-label="行動端底部導覽列"
      >
        <GlassTabs<NavPageId>
          aria-label="主要功能"
          size="lg"
          value={['dashboard', 'ai-correction', 'review-center', 'quiz-center'].includes(activePage) ? activePage : null}
          onValueChange={onNavigate}
          className="bg-[var(--secondary)] shadow-md [&_[role=radio]]:w-12 [&_[role=radio]]:px-0 [&_svg]:size-5"
          highlightClassName="bg-[var(--sidebar-primary)]"
          options={NAV_ITEMS.filter(({ id }) => ['dashboard', 'ai-correction', 'review-center', 'quiz-center'].includes(id))
            .map(({ id, label, icon: Icon }) => ({ value: id, label: null, 'aria-label': label, icon: <Icon /> }))}
        />
        <div className="ml-2">
          <GlassMenu open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
            <GlassMenuTrigger aria-label="更多功能" className="w-12 !px-0 bg-[var(--card)] shadow-md [&_svg]:size-5">
              <Menu />
            </GlassMenuTrigger>
            <GlassMenuContent side="top" align="end" aria-label="更多功能" className="!min-w-0">
              {NAV_ITEMS.filter(({ id }) => !['dashboard', 'ai-correction', 'review-center', 'quiz-center'].includes(id))
                .map(({ id, label, icon: Icon }) => (
                  <GlassMenuItem key={id} aria-label={label} title={label} onSelect={() => onNavigate(id)}
                    className={activePage === id ? 'bg-[var(--sidebar-primary)]' : ''}>
                    <Icon />
                  </GlassMenuItem>
                ))}
              <GlassMenuSeparator />
              {!isInstalled && (isInstallable || isIOS) && (
                <GlassMenuItem aria-label="安裝至主畫面" title="安裝至主畫面"
                  onSelect={() => isInstallable ? void install() : setIosGuideOpen(true)}>
                  <Download />
                </GlassMenuItem>
              )}
              <GlassMenuItem aria-label="登出帳號" title="登出帳號" onSelect={() => void logout()}>
                <LogOut />
              </GlassMenuItem>
            </GlassMenuContent>
          </GlassMenu>
        </div>
      </nav>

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
