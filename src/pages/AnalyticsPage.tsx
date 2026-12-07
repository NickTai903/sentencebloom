import { GlassButton } from '@/components/liquid-glass';
import React, { useMemo, useState } from 'react';
import { BarChart3, Layers, Loader2, Sparkles } from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import { requestWeaknessReport } from '../lib/apiClient';
import { SOURCE_TYPE_LABELS_ZH } from '../types/domain';
import { analyzeCrossSourceWeaknesses } from '../utils/analytics';
import { toDateKey } from '../utils/fsrs';

export const AnalyticsPage: React.FC = () => {
  const { authMode, data } = useAppState();
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiReport, setAiReport] = useState<{
    headline_zh: string;
    diagnosis_zh: string;
    mini_lesson_title: string;
    mini_lesson_body_zh: string;
    action_plan: string[];
    practice_prompts: Array<{
      chinese_prompt: string;
      target_grammar: string;
      reference_english: string;
    }>;
  } | null>(null);

  const weaknesses = useMemo(
    () =>
      analyzeCrossSourceWeaknesses({
        mistakes: data.mistakes,
        quizAttempts: data.quizAttempts,
      }),
    [data.mistakes, data.quizAttempts]
  );

  const top5Weaknesses = weaknesses.slice(0, 5);
  const crossSourceWeaknesses = weaknesses.filter((w) => w.isCrossSource);

  const masteryDistribution = useMemo(() => {
    const counts = { new: 0, learning: 0, reviewing: 0, mastered: 0 };
    for (const m of data.mistakes) {
      counts[m.review_status] = (counts[m.review_status] || 0) + 1;
    }
    return counts;
  }, [data.mistakes]);

  const weeklyAndMonthly = useMemo(() => {
    const nowMs = Date.now();
    const weekAgo = nowMs - 7 * 24 * 60 * 60 * 1000;
    const monthAgo = nowMs - 30 * 24 * 60 * 60 * 1000;

    const weekSessions = data.studySessions.filter(
      (s) => Date.parse(`${s.date_key}T00:00:00Z`) >= weekAgo
    );
    const monthSessions = data.studySessions.filter(
      (s) => Date.parse(`${s.date_key}T00:00:00Z`) >= monthAgo
    );

    const weekMinutes = Math.round(
      weekSessions.reduce((sum, s) => sum + s.duration_seconds, 0) / 60
    );
    const monthMinutes = Math.round(
      monthSessions.reduce((sum, s) => sum + s.duration_seconds, 0) / 60
    );
    const weekReviews = weekSessions.reduce((sum, s) => sum + s.reviewed_count, 0);
    const monthReviews = monthSessions.reduce((sum, s) => sum + s.reviewed_count, 0);

    return { weekMinutes, monthMinutes, weekReviews, monthReviews };
  }, [data.studySessions]);

  const accuracyByDate = useMemo(() => {
    const map = new Map<string, { total: number; correct: number }>();
    for (const att of data.quizAttempts) {
      const k = toDateKey(att.attempted_at);
      const curr = map.get(k) ?? { total: 0, correct: 0 };
      curr.total += 1;
      if (att.is_correct) curr.correct += 1;
      map.set(k, curr);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-10)
      .map(([dateKey, stat]) => ({
        dateKey,
        total: stat.total,
        pct: Math.round((stat.correct / stat.total) * 100),
      }));
  }, [data.quizAttempts]);

  const dueCount = data.mistakes.filter((m) => Date.parse(m.next_review_at) <= Date.now()).length;
  const reviewCompletionRate =
    data.mistakes.length > 0
      ? Math.round(
          ((data.mistakes.length - dueCount) / data.mistakes.length) * 100
        )
      : null;

  const handleGenerateAiWeaknessReport = async () => {
    setAiError(null);
    if (data.mistakes.length === 0) {
      setAiError('目前尚無錯題紀錄，無法進行個人化 AI 弱點診斷。');
      return;
    }
    if (authMode !== 'firebase') {
      setAiError('個人化 AI 短篇微課程生成需要登入 Google 帳號以安全呼叫伺服器端 Gemini API。');
      return;
    }
    setAiLoading(true);
    try {
      const res = await requestWeaknessReport({
        topWeaknesses: top5Weaknesses,
        crossSourceWeaknesses,
        totalMistakes: data.mistakes.length,
        totalEssays: data.essays.length,
        totalPatternPractices: data.patternPractices.length,
      });
      setAiReport(res);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : '無法產生弱點分析報告。');
    } finally {
      setAiLoading(false);
    }
  };

  const hasAnyData =
    data.mistakes.length > 0 || data.quizAttempts.length > 0 || data.studySessions.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-serif-display text-2xl sm:text-3xl font-semibold tracking-tight">
            AI 綜合弱點與學習分析
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            同步分析學測翻譯、Cool English 作文、Gemini 匯入與新句型實戰的真實學習紀錄（絕無假數據）
          </p>
        </div>

        <GlassButton size="md" material="tinted"
          type="button"
          onClick={() => void handleGenerateAiWeaknessReport()}
          disabled={aiLoading || data.mistakes.length === 0}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer self-start sm:self-auto"
        >
          {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          <span>生成 AI 個人化文法微課程</span>
        </GlassButton>
      </div>

      {aiError && (
        <div className="p-3.5 rounded-xl text-xs border border-[var(--diff-error-border)] bg-[var(--diff-error-bg)] text-[var(--diff-error-fg)]">
          {aiError}
        </div>
      )}

      {!hasAnyData ? (
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-10 text-center space-y-2">
          <BarChart3 className="w-8 h-8 mx-auto text-[var(--muted-foreground)]" />
          <h2 className="text-base font-semibold">尚無真實學習分析資料</h2>
          <p className="text-sm text-[var(--muted-foreground)]">
            系統僅根據資料庫中的真實批改、測驗與複習紀錄繪製分析圖表。請先新增翻譯訂正或匯入 Cool English 作文。
          </p>
        </div>
      ) : (
        <>
          {/* Weekly & Monthly + Mastery Overview */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 space-y-1">
              <div className="text-xs text-[var(--muted-foreground)]">本週學習時間 / 題數</div>
              <div className="font-mono-data text-2xl font-semibold">
                {weeklyAndMonthly.weekMinutes} 分鐘
              </div>
              <div className="text-xs text-[var(--muted-foreground)] font-mono-data">
                完成 {weeklyAndMonthly.weekReviews} 次複習
              </div>
            </div>

            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 space-y-1">
              <div className="text-xs text-[var(--muted-foreground)]">本月學習時間 / 題數</div>
              <div className="font-mono-data text-2xl font-semibold">
                {weeklyAndMonthly.monthMinutes} 分鐘
              </div>
              <div className="text-xs text-[var(--muted-foreground)] font-mono-data">
                完成 {weeklyAndMonthly.monthReviews} 次複習
              </div>
            </div>

            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 space-y-1">
              <div className="text-xs text-[var(--muted-foreground)]">今日排程完成率</div>
              <div className="font-mono-data text-2xl font-semibold">
                {reviewCompletionRate !== null ? `${reviewCompletionRate}%` : '—'}
              </div>
              <div className="text-xs text-[var(--muted-foreground)] font-mono-data">
                已掌握 {masteryDistribution.mastered} / {data.mistakes.length} 題
              </div>
            </div>

            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 space-y-1">
              <div className="text-xs text-[var(--muted-foreground)]">跨來源共同弱點</div>
              <div className="font-mono-data text-2xl font-semibold text-[var(--destructive)]">
                {crossSourceWeaknesses.length} 項
              </div>
              <div className="text-xs text-[var(--muted-foreground)]">
                翻譯與作文同時出現的盲點
              </div>
            </div>
          </div>

          {/* Top 5 Weaknesses & Cross-source table */}
          <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[var(--destructive)]" />
              <h2 className="text-base font-semibold">最常犯的五種錯誤與跨題型關聯</h2>
            </div>

            <div className="space-y-3">
              {top5Weaknesses.map((w) => (
                <div
                  key={w.category}
                  className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-medium text-sm">
                      {w.labelZh}{' '}
                      <span className="text-xs text-[var(--muted-foreground)] font-mono-data">
                        ({w.category})
                      </span>
                    </div>
                    <div className="text-xs font-mono-data text-[var(--muted-foreground)]">
                      累積 {w.count} 筆 · 重複錯 {w.repeatedCount} 次 · 未掌握 {w.unmasteredCount} 筆 · 正確率{' '}
                      {w.accuracyPct !== null ? `${w.accuracyPct}%` : '尚無測驗'}
                    </div>
                  </div>
                  <div className="text-xs text-[var(--muted-foreground)]">
                    來源分布：{w.sources.map((s) => SOURCE_TYPE_LABELS_ZH[s]).join('、')}
                    {w.isCrossSource && (
                      <span className="ml-2 text-[var(--diff-error-fg)] font-medium">
                        （跨翻譯與作文共同弱點）
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Mastery Distribution + Accuracy Curve */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-xs space-y-4">
              <h2 className="text-base font-semibold">錯題掌握度分布</h2>
              <div className="space-y-3 text-xs sm:text-sm">
                {[
                  { label: '尚未練習 (New)', count: masteryDistribution.new },
                  { label: '學習中 (Learning)', count: masteryDistribution.learning },
                  { label: '鞏固複習中 (Reviewing)', count: masteryDistribution.reviewing },
                  { label: '已掌握 (Mastered)', count: masteryDistribution.mastered },
                ].map((row) => {
                  const pct =
                    data.mistakes.length > 0
                      ? Math.round((row.count / data.mistakes.length) * 100)
                      : 0;
                  return (
                    <div key={row.label} className="space-y-1">
                      <div className="flex justify-between">
                        <span>{row.label}</span>
                        <span className="font-mono-data">
                          {row.count} 題 ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--secondary)] overflow-hidden">
                        <div
                          className="h-full bg-[var(--primary)] rounded-full transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-xs space-y-4">
              <h2 className="text-base font-semibold">近期測驗正確率紀錄</h2>
              {accuracyByDate.length === 0 ? (
                <p className="text-sm text-[var(--muted-foreground)]">
                  完成至少一次測驗作答後，此處將顯示每日正確率變化。
                </p>
              ) : (
                <div className="space-y-2.5 text-xs">
                  {accuracyByDate.map((pt) => (
                    <div key={pt.dateKey} className="flex items-center gap-3">
                      <span className="font-mono-data w-24 shrink-0 text-[var(--muted-foreground)]">
                        {pt.dateKey}
                      </span>
                      <div className="flex-1 h-2.5 rounded-full bg-[var(--secondary)] overflow-hidden">
                        <div
                          className="h-full bg-[var(--primary)] rounded-full"
                          style={{ width: `${pt.pct}%` }}
                        />
                      </div>
                      <span className="font-mono-data w-16 text-right">
                        {pt.pct}% ({pt.total})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* AI Generated Mini Lesson */}
          {aiReport && (
            <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-xs space-y-4">
              <h2 className="text-lg font-semibold">{aiReport.headline_zh}</h2>
              <p className="text-sm leading-relaxed">{aiReport.diagnosis_zh}</p>
              <div
                className="p-4 rounded-xl space-y-2 text-sm"
                style={{
                  backgroundColor: 'var(--diff-grammar-bg)',
                  color: 'var(--diff-grammar-fg)',
                  border: '1px solid var(--diff-grammar-border)',
                }}
              >
                <div className="font-semibold">{aiReport.mini_lesson_title}</div>
                <p className="leading-relaxed whitespace-pre-line">{aiReport.mini_lesson_body_zh}</p>
              </div>
              <div className="space-y-2">
                <div className="text-sm font-semibold">針對性新語境練習題</div>
                {(aiReport.practice_prompts ?? []).map((p, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-xs sm:text-sm space-y-1"
                  >
                    <div className="font-medium">{p.chinese_prompt}</div>
                    <div className="text-[var(--muted-foreground)]">目標文法：{p.target_grammar}</div>
                    <div className="font-mono-data text-xs">參考：{p.reference_english}</div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
