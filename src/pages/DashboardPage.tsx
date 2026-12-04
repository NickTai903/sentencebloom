import React from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  FileText,
  PenTool,
  PlusCircle,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import { ERROR_CATEGORY_LABELS_ZH, NavPageId, SOURCE_TYPE_LABELS_ZH } from '../types/domain';
import {
  computeDashboardMetrics,
  generateTodayAdviceFromRealData,
} from '../utils/analytics';

interface DashboardPageProps {
  onNavigate: (page: NavPageId, options?: { correctionTab?: string }) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ onNavigate }) => {
  const { data } = useAppState();
  const metrics = computeDashboardMetrics({
    gsatExamDate: data.settings.gsat_exam_date,
    mistakes: data.mistakes,
    quizAttempts: data.quizAttempts,
    studySessions: data.studySessions,
    patternPractices: data.patternPractices,
  });

  const advice = generateTodayAdviceFromRealData({
    mistakes: data.mistakes,
    essays: data.essays,
    quizAttempts: data.quizAttempts,
    patternPractices: data.patternPractices,
  });

  const recentMistakes = data.mistakes.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-serif-display text-2xl sm:text-3xl font-semibold tracking-tight text-balance">
            今日英文複習節奏
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            整合學測翻譯、Cool English 作文批改與新句型實戰的真實學習進度
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('ai-correction')}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-medium inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
        >
          <PlusCircle className="w-4 h-4" />
          快速新增批改紀錄
        </button>
      </div>

      {/* Top 3 Core KPI Cards (Strictly omitting recent translation score, weekly error rate delta, and streak days) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* 1. 學測倒數 */}
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
            <span>學測倒數</span>
            <CalendarClock className="w-4 h-4" />
          </div>
          <div className="mt-3">
            {metrics.gsatDaysRemaining !== null ? (
              <div className="flex items-baseline gap-2">
                <span className="font-mono-data text-3xl font-semibold">
                  {Math.max(0, metrics.gsatDaysRemaining)}
                </span>
                <span className="text-sm text-[var(--muted-foreground)]">天</span>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="text-base font-medium">尚未設定考試日期</div>
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="min-h-[40px] inline-flex items-center text-xs underline text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  前往設定學測日期
                </button>
              </div>
            )}
          </div>
          {data.settings.gsat_exam_date && (
            <div className="mt-2 text-xs text-[var(--muted-foreground)] font-mono-data">
              目標日期：{data.settings.gsat_exam_date}
            </div>
          )}
        </div>

        {/* 2. 今日待複習 */}
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
            <span>今日待複習</span>
            <RefreshCw className="w-4 h-4" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono-data text-3xl font-semibold text-[var(--destructive)]">
              {metrics.dueTodayCount}
            </span>
            <span className="text-sm text-[var(--muted-foreground)]">題到期</span>
          </div>
          <div className="mt-2 text-xs text-[var(--muted-foreground)] font-mono-data">
            今日已複習 {metrics.completedTodayCount} / 目標 {data.settings.daily_goal} 題
          </div>
        </div>

        {/* 3. 尚未掌握的錯誤 */}
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
            <span>尚未掌握的錯誤</span>
            <BookOpen className="w-4 h-4" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono-data text-3xl font-semibold">
              {metrics.unmasteredCount}
            </span>
            <span className="text-sm text-[var(--muted-foreground)]">
              / 累積 {metrics.totalMistakesCount} 筆
            </span>
          </div>
          <div className="mt-2 text-xs text-[var(--muted-foreground)]">
            需通過多日、手打與新語境應用才算掌握
          </div>
        </div>
      </div>

      {/* 4. 今日學習建議 */}
      <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-xs space-y-2.5">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Sparkles className="w-4 h-4 text-[var(--destructive)]" />
          <h2>今日學習建議</h2>
        </div>
        <p className="text-sm leading-relaxed text-[var(--foreground)]">{advice}</p>
      </section>

      {/* 5, 6, 7. 三大練習模組入口：翻譯錯誤複習 / 作文弱點加強 / 新句型應用 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-xs flex flex-col justify-between space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">翻譯錯誤複習</span>
              <PenTool className="w-4 h-4 text-[var(--muted-foreground)]" />
            </div>
            <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
              待克服學測翻譯與匯入錯題：<span className="font-mono-data font-medium text-[var(--foreground)]">{metrics.translationReviewCount}</span> 筆
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('review-center')}
            className="min-h-[42px] w-full px-4 py-2 rounded-xl bg-[var(--secondary)] hover:opacity-90 text-sm font-medium inline-flex items-center justify-between cursor-pointer"
          >
            <span>開始翻譯複習</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-xs flex flex-col justify-between space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">作文弱點加強</span>
              <FileText className="w-4 h-4 text-[var(--muted-foreground)]" />
            </div>
            <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
              Cool English 作文累積：<span className="font-mono-data font-medium text-[var(--foreground)]">{data.essays.length}</span> 篇 · 未掌握 <span className="font-mono-data font-medium text-[var(--foreground)]">{metrics.essayWeaknessCount}</span> 處
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('ai-correction', { correctionTab: 'cool-english' })}
            className="min-h-[42px] w-full px-4 py-2 rounded-xl bg-[var(--secondary)] hover:opacity-90 text-sm font-medium inline-flex items-center justify-between cursor-pointer"
          >
            <span>匯入 / 複習作文</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-xs flex flex-col justify-between space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">新句型應用</span>
              <BookOpen className="w-4 h-4 text-[var(--muted-foreground)]" />
            </div>
            <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
              已完成造句實戰：<span className="font-mono-data font-medium text-[var(--foreground)]">{metrics.patternPracticeCount}</span> 次 · 針對弱點推薦高分句型
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('sentence-patterns')}
            className="min-h-[42px] w-full px-4 py-2 rounded-xl bg-[var(--secondary)] hover:opacity-90 text-sm font-medium inline-flex items-center justify-between cursor-pointer"
          >
            <span>練習新句型</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 8. 最近新增的錯誤 & 9. 快速新增批改紀錄 */}
      <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">最近新增的錯誤</h2>
            <p className="text-xs text-[var(--muted-foreground)]">
              所有錯誤均保留原始作答並納入跨來源弱點分析
            </p>
          </div>
          {data.mistakes.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('mistake-notebook')}
              className="min-h-[40px] inline-flex items-center text-xs font-medium underline text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
            >
              查看全部錯誤筆記
            </button>
          )}
        </div>

        {recentMistakes.length === 0 ? (
          <div className="p-6 rounded-xl bg-[var(--background)] border border-[var(--border)] text-center space-y-3">
            <p className="text-sm text-[var(--muted-foreground)]">
              目前尚無錯題紀錄。立即上傳手寫翻譯照片、匯入 Cool English 作文或貼上 Gemini 批改結果。
            </p>
            <div className="flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('ai-correction', { correctionTab: 'upload' })}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-medium cursor-pointer"
              >
                上傳手寫翻譯
              </button>
              <button
                type="button"
                onClick={() => onNavigate('ai-correction', { correctionTab: 'cool-english' })}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--secondary)] text-xs font-medium cursor-pointer"
              >
                匯入 Cool English 作文
              </button>
              <button
                type="button"
                onClick={() => onNavigate('ai-correction', { correctionTab: 'gemini-import' })}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--border)] text-xs font-medium cursor-pointer"
              >
                Gemini JSON 匯入
              </button>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {recentMistakes.map((m) => (
              <div key={m.mistake_id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
                  <span>{SOURCE_TYPE_LABELS_ZH[m.source_type]}</span>
                  <span aria-hidden="true">·</span>
                  <span>{ERROR_CATEGORY_LABELS_ZH[m.error_category] ?? m.error_category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-data">掌握度 {m.mastery_level}%</span>
                </div>
                <div className="text-sm">
                  <span
                    className="px-1.5 py-0.5 rounded line-through mr-2"
                    style={{
                      backgroundColor: 'var(--diff-error-bg)',
                      color: 'var(--diff-error-fg)',
                    }}
                  >
                    {m.original_segment || m.original_text}
                  </span>
                  <span
                    className="px-1.5 py-0.5 rounded font-medium"
                    style={{
                      backgroundColor: 'var(--diff-correct-bg)',
                      color: 'var(--diff-correct-fg)',
                    }}
                  >
                    {m.corrected_segment || m.corrected_text}
                  </span>
                </div>
                <p className="text-xs text-[var(--muted-foreground)] line-clamp-2">
                  {m.error_explanation}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
