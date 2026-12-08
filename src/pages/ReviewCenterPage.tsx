import { GlassButton } from '@/components/liquid-glass';
import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, RefreshCw, XCircle } from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import { SentenceDiffView } from '../components/SentenceDiffView';
import { ERROR_CATEGORY_LABELS_ZH, NavPageId, SOURCE_TYPE_LABELS_ZH } from '../types/domain';

interface ReviewCenterPageProps {
  onNavigate: (page: NavPageId) => void;
}

function normalizeSentenceForCompare(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[.,!?;:"'()]/g, '')
    .replace(/\s+/g, ' ');
}

export const ReviewCenterPage: React.FC<ReviewCenterPageProps> = ({ onNavigate }) => {
  const { data, recordQuizResult } = useAppState();
  const [typedRecall, setTypedRecall] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [startedAtMs, setStartedAtMs] = useState<number>(() => Date.now());
  const [lastFeedback, setLastFeedback] = useState<{
    isCorrect: boolean;
    delta: number;
    intervalDays: number;
  } | null>(null);
  const [includeUpcoming, setIncludeUpcoming] = useState(false);

  const reviewQueue = useMemo(() => {
    const nowMs = Date.now();
    const list = includeUpcoming
      ? [...data.mistakes]
      : data.mistakes.filter((m) => Date.parse(m.next_review_at) <= nowMs);

    return list.sort((a, b) => Date.parse(a.next_review_at) - Date.parse(b.next_review_at));
  }, [data.mistakes, includeUpcoming]);

  const current = reviewQueue[0] ?? null;

  const handleSubmitRecall = async (forcedCorrect?: boolean) => {
    if (!current) return;
    const elapsed = Date.now() - startedAtMs;
    const userVal = typedRecall.trim();
    const exactMatch =
      userVal.length > 0 &&
      (normalizeSentenceForCompare(userVal) === normalizeSentenceForCompare(current.corrected_text) ||
        normalizeSentenceForCompare(userVal) === normalizeSentenceForCompare(current.advanced_text));

    const isCorrect = typeof forcedCorrect === 'boolean' ? forcedCorrect : exactMatch;
    const res = await recordQuizResult({
      mistake: current,
      quizMode: 'typing_correction',
      promptText: current.chinese_meaning,
      userAnswer: userVal || (isCorrect ? current.corrected_text : '(需要加強)'),
      correctAnswer: current.corrected_text,
      isCorrect,
      responseTimeMs: elapsed,
      explanationZh: current.error_explanation,
    });

    setLastFeedback({
      isCorrect,
      delta: res.masteryDelta,
      intervalDays: res.intervalDays,
    });
    setRevealed(false);
    setTypedRecall('');
    setStartedAtMs(Date.now());
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-serif-display text-2xl sm:text-3xl font-semibold tracking-tight">
            FSRS 智慧複習中心
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            依據遺忘風險、穩定度、作答時間與題型表現動態排程。單靠選擇或一次答對不會標記為已掌握。
          </p>
        </div>

        <GlassButton size="md" material="tinted"
          type="button"
          onClick={() => setIncludeUpcoming((v) => !v)}
          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[var(--card)] border border-[var(--border)] text-xs font-medium cursor-pointer self-start sm:self-auto"
        >
          {includeUpcoming ? '僅顯示今日到期錯題' : `展開全部錯題練習 (${data.mistakes.length})`}
        </GlassButton>
      </div>

      {lastFeedback && (
        <div
          className="p-4 rounded-2xl text-sm flex flex-wrap items-center justify-between gap-2"
          style={{
            backgroundColor: lastFeedback.isCorrect
              ? 'var(--diff-correct-bg)'
              : 'var(--diff-error-bg)',
            color: lastFeedback.isCorrect
              ? 'var(--diff-correct-fg)'
              : 'var(--diff-error-fg)',
            border: `1px solid ${
              lastFeedback.isCorrect ? 'var(--diff-correct-border)' : 'var(--diff-error-border)'
            }`,
          }}
        >
          <span>
            {lastFeedback.isCorrect
              ? `上次複習表現良好！掌握度 ${lastFeedback.delta >= 0 ? `+${lastFeedback.delta}` : lastFeedback.delta}%`
              : `上次複習答錯，掌握度 ${lastFeedback.delta}%，系統已重新安排密集複習`}
          </span>
          <span className="font-mono-data text-xs">
            下次複習間隔：{lastFeedback.intervalDays < 1 ? '6 小時後' : `${lastFeedback.intervalDays} 天後`}
          </span>
        </div>
      )}

      {!current ? (
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-8 text-center space-y-3">
          <RefreshCw className="w-8 h-8 mx-auto text-[var(--muted-foreground)]" />
          <h2 className="text-base font-semibold">
            {data.mistakes.length === 0 ? '尚無可複習的錯題' : '今日到期複習已全部完成'}
          </h2>
          <p className="text-sm text-[var(--muted-foreground)]">
            {data.mistakes.length === 0
              ? '請先到 AI 批改中心上傳題目或匯入資料。'
              : '您可以切換至「測驗中心」進行新語境應用，或至「新句型應用」練習造句。'}
          </p>
          <div className="flex flex-wrap justify-center gap-2.5 pt-1">
            {data.mistakes.length === 0 ? (
              <GlassButton size="md" material="tinted"
                type="button"
                onClick={() => onNavigate('ai-correction')}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-medium cursor-pointer"
              >
                前往 AI 批改
              </GlassButton>
            ) : (
              <>
                <GlassButton size="md" material="tinted"
                  type="button"
                  onClick={() => setIncludeUpcoming(true)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--secondary)] text-xs font-medium cursor-pointer"
                >
                  提前複習未來排程
                </GlassButton>
                <GlassButton size="md" material="tinted"
                  type="button"
                  onClick={() => onNavigate('quiz-center')}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-medium cursor-pointer"
                >
                  前往五合一測驗中心
                </GlassButton>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
            <span>
              待複習剩餘 <strong className="font-mono-data text-[var(--foreground)]">{reviewQueue.length}</strong> 題 ·{' '}
              {SOURCE_TYPE_LABELS_ZH[current.source_type]} ·{' '}
              {ERROR_CATEGORY_LABELS_ZH[current.error_category] ?? current.error_category}
            </span>
            <span className="font-mono-data inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              穩定度 {current.stability} · 難度 {current.difficulty} · 掌握 {current.mastery_level}%
            </span>
          </div>

          <div className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-2">
            <div className="text-xs text-[var(--muted-foreground)]">題目與原始錯句提示</div>
            <div className="text-base font-medium">{current.chinese_meaning}</div>
            <div className="text-xs text-[var(--muted-foreground)] font-mono-data">
              過去錯寫：{current.original_text}
            </div>
          </div>

          <div>
            <label
              htmlFor="fsrs-recall-input"
              className="block text-xs font-medium text-[var(--muted-foreground)] mb-1.5"
            >
              請自行輸入修正後的正確英文句子（主動回憶）
            </label>
            <textarea
              id="fsrs-recall-input"
              rows={3}
              value={typedRecall}
              onChange={(e) => setTypedRecall(e.target.value)}
              placeholder="請在查看解答前，嘗試打出完全正確的英文句子..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm font-mono-data"
            />
          </div>

          {!revealed ? (
            <div className="flex flex-wrap gap-3">
              <GlassButton size="md" material="tinted"
                type="button"
                onClick={() => setRevealed(true)}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-medium cursor-pointer"
              >
                核對答案與逐字訂正
              </GlassButton>
            </div>
          ) : (
            <div className="space-y-4 pt-2 border-t border-[var(--border)]">
              <SentenceDiffView
                originalText={typedRecall.trim() || current.original_text}
                correctedText={current.corrected_text}
                advancedText={current.advanced_text}
                grammarRule={current.grammar_rule}
                explanationZh={current.error_explanation}
                learningTip={current.learning_tip}
              />

              <div className="flex flex-wrap gap-3">
                <GlassButton size="md" material="tinted"
                  type="button"
                  onClick={() => void handleSubmitRecall(false)}
                  className="min-h-[44px] flex-1 px-4 py-2.5 rounded-xl border border-[var(--diff-error-border)] bg-[var(--diff-error-bg)] text-[var(--diff-error-fg)] text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <XCircle className="w-4 h-4" />
                  還不熟，重新密集排程
                </GlassButton>
                <GlassButton size="md" material="tinted"
                  type="button"
                  onClick={() => void handleSubmitRecall(true)}
                  className="min-h-[44px] flex-1 px-4 py-2.5 rounded-xl border border-[var(--diff-correct-border)] bg-[var(--diff-correct-bg)] text-[var(--diff-correct-fg)] text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  已正確修正，延長間隔
                </GlassButton>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
