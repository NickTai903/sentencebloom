import React from 'react';
import { BookOpen, CheckCircle2, Lock, Sparkles } from 'lucide-react';
import { useAppState } from '../context/AppStateContext';

export const LoginPage: React.FC = () => {
  const { signInWithGoogle, enterLocalSandbox, authError, serverHealth } = useAppState();

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] flex flex-col justify-center px-4 py-10">
      <div className="max-w-4xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Editorial Left Column */}
        <div className="lg:col-span-7 flex flex-col justify-between bg-[var(--card)] border border-[var(--border)] rounded-2xl p-7 sm:p-10 shadow-sm">
          <div className="space-y-5">
            <div className="text-xs font-medium text-[var(--muted-foreground)] tracking-wide">
              學測英文翻譯 · Cool English 作文 · FSRS 間隔複習
            </div>
            <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold leading-tight text-balance">
              SentenceBloom
            </h1>
            <p className="text-base text-[var(--muted-foreground)] leading-relaxed">
              將每一次手寫翻譯訂正與 Cool English 作文批改，轉化為可追蹤、可測驗、能遷移至新句型的長期英文實力。
            </p>

            <div className="pt-4 border-t border-[var(--border)] grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-[var(--destructive)] shrink-0 mt-0.5" />
                <div>
                  <div className="font-medium">保留原文逐字對照</div>
                  <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
                    完整保留手寫原句與錯誤位置，清楚區分基礎訂正與進階改寫。
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <BookOpen className="w-4 h-4 text-[var(--foreground)] shrink-0 mt-0.5" />
                <div>
                  <div className="font-medium">跨題型弱點關聯</div>
                  <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
                    自動彙整翻譯題與作文的共同文法盲點，針對弱點安排新句型造句。
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-6 mt-6 border-t border-[var(--border)] flex flex-wrap items-center gap-4 text-xs text-[var(--muted-foreground)]">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              私人資料僅限本人存取
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {serverHealth?.geminiConfigured
                ? 'AI 伺服器連線就緒'
                : '支援 Gemini JSON 與 Cool English 匯入'}
            </span>
          </div>
        </div>

        {/* Auth Card Right Column */}
        <div className="lg:col-span-5 bg-[var(--card)] border border-[var(--border)] rounded-2xl p-7 sm:p-8 shadow-sm flex flex-col justify-center space-y-5">
          <div className="space-y-2">
            <h2 className="text-xl font-semibold">登入開始複習</h2>
            <p className="text-sm text-[var(--muted-foreground)] leading-relaxed">
              登入 Google 帳號以跨裝置同步您的錯題資料庫、FSRS 排程與上傳圖片紀錄。
            </p>
          </div>

          {authError && (
            <div className="p-3.5 rounded-xl text-xs leading-relaxed border border-[var(--diff-error-border)] bg-[var(--diff-error-bg)] text-[var(--diff-error-fg)]">
              {authError}
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-medium hover:opacity-90 transition-opacity cursor-pointer flex items-center justify-center gap-2"
            >
              使用 Google 帳號登入
            </button>

            <button
              type="button"
              onClick={enterLocalSandbox}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm font-medium text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer"
            >
              本機試用模式（不連線雲端）
            </button>
          </div>

          <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
            說明：未登入狀態下無法讀取任何雲端私人學習資料。本機試用模式資料僅保存於目前瀏覽器，並可隨時匯出備份。
          </p>
        </div>
      </div>
    </div>
  );
};
