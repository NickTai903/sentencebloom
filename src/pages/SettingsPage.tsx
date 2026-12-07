import { GlassButton } from '@/components/liquid-glass';
import React, { useState } from 'react';
import { GlassSelect } from '@/components/liquid-glass/glass-select';
import { Bell, CheckCircle2, Download, Save, Upload } from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import { firebaseConfig } from '../lib/firebase';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const SettingsPage: React.FC = () => {
  const {
    authMode,
    data,
    serverHealth,
    updateSettings,
    markNotificationRead,
    exportBackupJson,
    importBackupJson,
  } = useAppState();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const [examDate, setExamDate] = useState(data.settings.gsat_exam_date);
  const [dailyGoal, setDailyGoal] = useState(data.settings.daily_goal);
  const [notifEnabled, setNotifEnabled] = useState(data.settings.notifications_enabled);
  const [reminderTime, setReminderTime] = useState(data.settings.reminder_time || '20:00');
  const [reminderFreq, setReminderFreq] = useState(data.settings.reminder_frequency || 'daily');
  const [themeMode, setThemeMode] = useState(data.settings.theme_mode);
  const [reducedMotion, setReducedMotion] = useState(data.settings.reduced_motion);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [notifPermissionMsg, setNotifPermissionMsg] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedNotice(null);
    await updateSettings({
      gsat_exam_date: examDate,
      daily_goal: Number(dailyGoal) || 10,
      notifications_enabled: notifEnabled,
      reminder_time: reminderTime,
      reminder_frequency: reminderFreq,
      theme_mode: themeMode,
      reduced_motion: reducedMotion,
    });
    setSavedNotice('設定已儲存並同步套用！');
  };

  const handleRequestBrowserPush = async () => {
    setNotifPermissionMsg(null);
    if (typeof Notification === 'undefined') {
      setNotifPermissionMsg('此瀏覽器不支援 Web Push 通知。');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'denied') {
      setNotifPermissionMsg(
        '通知權限已遭拒絕。若需在 Android 手機收到每日複習提醒，請於瀏覽器網站設定中允許通知權限。'
      );
      setNotifEnabled(false);
      await updateSettings({ notifications_enabled: false });
      return;
    }
    if (perm === 'granted') {
      setNotifEnabled(true);
      await updateSettings({ notifications_enabled: true });
      try {
        new Notification('SentenceBloom 複習提醒已啟用', {
          body: `每日將於 ${reminderTime} 提醒您複習待加強的英文錯題。`,
          icon: '/pwa-192x192.png',
        });
      } catch {
        // ServiceWorker notification fallback on mobile browsers
      }
      setNotifPermissionMsg('已取得瀏覽器推播通知權限！');
    }
  };

  const handleDownloadBackup = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sentencebloom-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = async (files: FileList | null) => {
    if (!files || !files[0]) return;
    setBackupMsg(null);
    try {
      const text = await files[0].text();
      const res = await importBackupJson(text);
      setBackupMsg(`備份還原完成，共匯入 ${res.importedMistakes} 筆新錯題紀錄。`);
    } catch (err) {
      setBackupMsg(err instanceof Error ? err.message : '備份檔案解析失敗。');
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-serif-display text-2xl sm:text-3xl font-semibold tracking-tight">
          系統設定與連線檢查
        </h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          管理學測倒數日期、每日學習目標、推播通知、深色模式、PWA 安裝與資料備份
        </p>
      </div>

      <form
        onSubmit={(e) => void handleSaveSettings(e)}
        className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-xs space-y-5"
      >
        <h2 className="text-base font-semibold">1. 學測倒數與顯示偏好</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="gsat-date-input"
              className="block text-xs font-medium text-[var(--muted-foreground)] mb-1"
            >
              學測考試日期（由您自行設定，系統不自行假設）
            </label>
            <input
              id="gsat-date-input"
              type="date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm font-mono-data"
            />
          </div>

          <div>
            <label
              htmlFor="daily-goal-input"
              className="block text-xs font-medium text-[var(--muted-foreground)] mb-1"
            >
              每日複習目標題數
            </label>
            <input
              id="daily-goal-input"
              type="number"
              min={1}
              max={100}
              value={dailyGoal}
              onChange={(e) => setDailyGoal(Number(e.target.value))}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm font-mono-data"
            />
          </div>

          <GlassSelect
            label="外觀主題"
            className="w-full"
            value={themeMode}
            onValueChange={(mode) => {
              if (mode === 'light' || mode === 'dark' || mode === 'system') setThemeMode(mode);
            }}
            options={[
              { value: 'light', label: '白色（淺色模式）' },
              { value: 'dark', label: '深色模式' },
              { value: 'system', label: '跟隨系統設定' },
            ]}
          />

          <div className="flex items-center gap-3 pt-5">
            <input
              id="reduced-motion-checkbox"
              type="checkbox"
              checked={reducedMotion}
              onChange={(e) => setReducedMotion(e.target.checked)}
              className="w-4 h-4 accent-[var(--primary)]"
            />
            <label htmlFor="reduced-motion-checkbox" className="text-sm">
              減少動態效果 (Reduce Motion)
            </label>
          </div>
        </div>

        <div className="pt-4 border-t border-[var(--border)] space-y-4">
          <h2 className="text-base font-semibold">2. 複習提醒與推播設定</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="flex items-center gap-3">
              <input
                id="notif-enabled-checkbox"
                type="checkbox"
                checked={notifEnabled}
                onChange={(e) => setNotifEnabled(e.target.checked)}
                className="w-4 h-4 accent-[var(--primary)]"
              />
              <label htmlFor="notif-enabled-checkbox" className="text-sm">
                啟用複習提醒
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--muted-foreground)] mb-1">
                每日提醒時間
              </label>
              <input
                type="time"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm font-mono-data"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--muted-foreground)] mb-1">
                提醒頻率
              </label>
              <select
                value={reminderFreq}
                onChange={(e) =>
                  setReminderFreq(
                    e.target.value as 'daily' | 'every_2_days' | 'weekdays' | 'off'
                  )
                }
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
              >
                <option value="daily">每日提醒</option>
                <option value="weekdays">週一至週五</option>
                <option value="every_2_days">每兩天一次</option>
                <option value="off">暫停通知</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <GlassButton size="md" material="tinted"
              type="button"
              onClick={() => void handleRequestBrowserPush()}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--secondary)] text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              測試與授權瀏覽器 / Android 推播通知
            </GlassButton>
            {notifPermissionMsg && (
              <span className="text-xs text-[var(--muted-foreground)]">{notifPermissionMsg}</span>
            )}
          </div>
        </div>

        {savedNotice && (
          <div
            className="p-3 rounded-xl text-xs font-medium flex items-center gap-2"
            style={{
              backgroundColor: 'var(--diff-correct-bg)',
              color: 'var(--diff-correct-fg)',
              border: '1px solid var(--diff-correct-border)',
            }}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{savedNotice}</span>
          </div>
        )}

        <GlassButton size="md" material="tinted"
          type="submit"
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>儲存系統設定</span>
        </GlassButton>
      </form>

      {/* Notification Inbox */}
      {data.notifications.length > 0 && (
        <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-xs space-y-3">
          <h2 className="text-base font-semibold">複習提醒紀錄</h2>
          <div className="divide-y divide-[var(--border)]">
            {data.notifications.map((n) => (
              <div key={n.notification_id} className="py-3 flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-medium">{n.title}</div>
                  <div className="text-xs text-[var(--muted-foreground)]">{n.body}</div>
                </div>
                {!n.is_read && (
                  <GlassButton size="md" material="tinted"
                    type="button"
                    onClick={() => markNotificationRead(n.notification_id)}
                    className="min-h-[40px] text-xs underline shrink-0 cursor-pointer"
                  >
                    標為已讀
                  </GlassButton>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* PWA Install & Data Backup */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-xs space-y-3">
          <h2 className="text-base font-semibold">Samsung Android PWA 安裝狀態</h2>
          <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
            支援 Chrome 與 Samsung Internet 加入主畫面、Standalone 獨立視窗、Safe Area 適配與離線瀏覽。
          </p>
          {isInstalled ? (
            <div className="text-xs font-medium text-[var(--diff-correct-fg)]">
              已安裝為獨立 PWA 應用程式執行中
            </div>
          ) : isInstallable ? (
            <GlassButton size="md" material="tinted"
              type="button"
              onClick={() => void install()}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              立即安裝至主畫面
            </GlassButton>
          ) : (
            <p className="text-xs text-[var(--muted-foreground)]">
              {isIOS
                ? 'iOS Safari 請點選下方「分享」→「加入主畫面」。'
                : '若瀏覽器未自動跳出安裝提示，請開啟瀏覽器右上角選單選擇「安裝應用程式」或「加到主畫面」。'}
            </p>
          )}
        </section>

        <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-xs space-y-3">
          <h2 className="text-base font-semibold">資料匯出與備份還原</h2>
          <p className="text-xs text-[var(--muted-foreground)]">
            可隨時將錯題資料庫與 Cool English 作文備份成 JSON 檔案，或匯入還原。
          </p>
          <div className="flex flex-wrap gap-2.5">
            <GlassButton size="md" material="tinted"
              type="button"
              onClick={handleDownloadBackup}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--secondary)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              匯出 JSON 備份
            </GlassButton>
            <label className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--border)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>匯入備份檔</span>
              <input
                type="file"
                accept="application/json"
                className="sr-only"
                onChange={(e) => void handleImportBackup(e.target.files)}
              />
            </label>
          </div>
          {backupMsg && <p className="text-xs text-[var(--muted-foreground)]">{backupMsg}</p>}
        </section>
      </div>

      {/* Real Connection Status (never claims fake connectivity) */}
      <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-xs space-y-2 text-xs">
        <h2 className="text-sm font-semibold">後端與服務連線檢查</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[var(--muted-foreground)]">
          <div>
            驗證模式：{authMode === 'firebase' ? 'Google Firebase Auth 已連線' : '本機試用模式'}
          </div>
          <div>
            Firestore 專案：<span className="font-mono-data">{firebaseConfig.projectId}</span>
          </div>
          <div>
            AI 服務
            {serverHealth?.aiConfigured
              ? `已就緒 (${serverHealth.model})`
              : '伺服器尚未設定 GEMINI_API_KEY（請於部署環境 Secrets 設定）'}
          </div>
        </div>
      </section>
    </div>
  );
};
