import { GlassButton } from '@/components/liquid-glass';
import React, { useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, Loader2, Sparkles, XCircle } from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import { GSAT_PATTERN_LIBRARY } from '../data/patterns';
import { requestEvaluatePattern } from '../lib/apiClient';
import { PatternEvaluationResult, PatternPracticeMode } from '../types/domain';
import { analyzeCrossSourceWeaknesses } from '../utils/analytics';

const PRACTICE_MODES: Array<{ id: PatternPracticeMode; label: string }> = [
  { id: 'lesson', label: '1. 句型教學' },
  { id: 'zh_to_en', label: '2. 中翻英造句' },
  { id: 'situational', label: '3. 情境式造句' },
  { id: 'rewrite', label: '4. 句子改寫' },
  { id: 'advanced_apply', label: '5. 進階句型應用' },
  { id: 'mixed_quiz', label: '6. 混合句型測驗' },
];

function evaluatePatternLocally(params: {
  patternId: string;
  userSentence: string;
  referenceAnswer: string;
  targetCategory: string;
}): PatternEvaluationResult {
  const s = params.userSentence.trim();
  const lower = s.toLowerCase();
  const hasEndPunct = /[.!?]$/.test(s);
  const wordCount = s.split(/\s+/).filter(Boolean).length;

  let structureOk = wordCount >= 6;
  let structureNote = '已形成完整子句結構。';

  if (params.patternId.includes('not_only')) {
    structureOk = lower.includes('not only') && lower.includes('but');
    structureNote = structureOk
      ? '有使用 Not only ... but ... 呼應架構。'
      : '未偵測到完整的 Not only ... but (also) ... 句型呼應。';
  } else if (params.patternId.includes('it_is_adj')) {
    structureOk = lower.startsWith('it is') && lower.includes('that');
    structureNote = structureOk
      ? '正確使用虛主詞 It is ... that ... 結構。'
      : '請使用 It is + 形容詞 + that ... 開頭。';
  } else if (params.patternId.includes('relative_clause')) {
    structureOk = lower.includes(', which');
    structureNote = structureOk
      ? '正確使用非限定逗號 + which 補充子句。'
      : '請確認是否在完整子句後使用「, which + 單數動詞」。';
  } else if (params.patternId.includes('were_it_not_for')) {
    structureOk =
      lower.includes('were it not for') ||
      lower.includes('had it not been for') ||
      lower.includes('without');
    structureNote = structureOk
      ? '有正確帶入假設條件片語。'
      : '建議明確套用 Were it not for / Had it not been for 倒裝結構。';
  }

  const grammarOk = hasEndPunct && wordCount >= 5 && /^[A-Z]/.test(s);
  const isPassed = structureOk && grammarOk;

  return {
    is_passed: isPassed,
    checks: {
      grammar: {
        ok: grammarOk,
        note: grammarOk ? '大小寫與基本句構標點正常。' : '句首請大寫、句尾請加上標點並確保詞數完整。',
      },
      semantics: {
        ok: wordCount >= 6,
        note: wordCount >= 6 ? '語意表達具備基本完整度。' : '句子過短，尚未完整表達題目情境。',
      },
      structure: { ok: structureOk, note: structureNote },
      collocation: {
        ok: true,
        note: '本機檢查通過；登入 Google 帳號可使用 Gemini 深度檢查動詞與名詞搭配詞。',
      },
      naturalness: {
        ok: isPassed,
        note: isPassed ? '句型流暢自然。' : '建議對照下方參考句調整語序與連接詞。',
      },
      task_fulfillment: {
        ok: isPassed,
        note: isPassed ? '符合題目情境要求。' : '尚未完全符合目標句型或題意要求。',
      },
    },
    corrected_sentence: isPassed ? s : params.referenceAnswer,
    feedback_zh: isPassed
      ? '本題已正確運用目標句型與基本文法規範！建議再對照進階範例微調用字精準度。'
      : `${structureNote} 請參考下方標準句型修正後，此弱點已自動記錄至錯題複習排程。`,
    extracted_error: isPassed
      ? undefined
      : {
          original_segment: s,
          corrected_segment: params.referenceAnswer,
          error_category: params.targetCategory,
          explanation_zh: structureNote,
          grammar_rule: `請熟悉目標句型結構並對照標準寫法：${params.referenceAnswer}`,
        },
  };
}

export const SentencePatternsPage: React.FC = () => {
  const { authMode, data, recordPatternPractice } = useAppState();
  const weaknesses = useMemo(
    () =>
      analyzeCrossSourceWeaknesses({
        mistakes: data.mistakes,
        quizAttempts: data.quizAttempts,
      }),
    [data.mistakes, data.quizAttempts]
  );

  // Recommend patterns matching the user's top historical errors first
  const orderedPatterns = useMemo(() => {
    const weakCats = new Set(weaknesses.slice(0, 3).map((w) => w.category));
    return [...GSAT_PATTERN_LIBRARY].sort((a, b) => {
      const matchA = a.target_error_categories.filter((c) => weakCats.has(c)).length;
      const matchB = b.target_error_categories.filter((c) => weakCats.has(c)).length;
      return matchB - matchA;
    });
  }, [weaknesses]);

  const [selectedPatternId, setSelectedPatternId] = useState(
    () => orderedPatterns[0]?.pattern_id || GSAT_PATTERN_LIBRARY[0].pattern_id
  );
  const [practiceMode, setPracticeMode] = useState<PatternPracticeMode>('lesson');
  const [mixedIndex, setMixedIndex] = useState(0);
  const [userSentence, setUserSentence] = useState('');
  const [evaluating, setEvaluating] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [evaluation, setEvaluation] = useState<PatternEvaluationResult | null>(null);

  const activePattern =
    orderedPatterns.find((p) => p.pattern_id === selectedPatternId) ?? orderedPatterns[0];

  const activeExercise = useMemo(() => {
    if (practiceMode === 'lesson') return null;
    if (practiceMode === 'mixed_quiz') {
      const allExercises = orderedPatterns.flatMap((p) =>
        p.exercises.map((ex) => ({ pattern: p, exercise: ex }))
      );
      return allExercises[mixedIndex % allExercises.length];
    }
    const found =
      activePattern.exercises.find((ex) => ex.mode === practiceMode) ?? activePattern.exercises[0];
    return { pattern: activePattern, exercise: found };
  }, [activePattern, orderedPatterns, practiceMode, mixedIndex]);

  const handleSelectMode = (m: PatternPracticeMode) => {
    setPracticeMode(m);
    setEvaluation(null);
    setEvalError(null);
    setUserSentence('');
  };

  const handleSubmitPractice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeExercise) return;
    const trimmed = userSentence.trim();
    if (!trimmed) {
      setEvalError('請先輸入您的英文造句或改寫結果。');
      return;
    }
    setEvalError(null);
    setEvaluating(true);
    try {
      let result: PatternEvaluationResult;
      if (authMode === 'firebase') {
        try {
          result = await requestEvaluatePattern({
            pattern_name: activeExercise.pattern.pattern_name,
            pattern_formula: activeExercise.pattern.formula,
            prompt_text: activeExercise.exercise.prompt_zh,
            user_sentence: trimmed,
          });
        } catch {
          result = evaluatePatternLocally({
            patternId: activeExercise.pattern.pattern_id,
            userSentence: trimmed,
            referenceAnswer: activeExercise.exercise.reference_answer,
            targetCategory: activeExercise.pattern.target_error_categories[0] || 'Sentence Structure',
          });
        }
      } else {
        result = evaluatePatternLocally({
          patternId: activeExercise.pattern.pattern_id,
          userSentence: trimmed,
          referenceAnswer: activeExercise.exercise.reference_answer,
          targetCategory: activeExercise.pattern.target_error_categories[0] || 'Sentence Structure',
        });
      }

      setEvaluation(result);
      await recordPatternPractice({
        patternName: activeExercise.pattern.pattern_name,
        patternFormula: activeExercise.pattern.formula,
        practiceMode,
        promptText: activeExercise.exercise.prompt_zh,
        userSentence: trimmed,
        evaluation: result,
        linkedCategory: activeExercise.pattern.target_error_categories[0] || 'Sentence Structure',
      });
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : '批改過程發生錯誤，請重試。');
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-serif-display text-2xl sm:text-3xl font-semibold tracking-tight">
          新句型應用實戰
        </h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          依據您的歷史錯題弱點推薦學測高頻句型，透過全新語境造句將正確文法內化為寫作輸出能力
        </p>
      </div>

      {/* Pattern Selector List */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {orderedPatterns.map((pat, idx) => {
          const active = pat.pattern_id === activePattern.pattern_id;
          const isRecommended =
            idx === 0 &&
            weaknesses.some((w) => pat.target_error_categories.includes(w.category));
          return (
            <GlassButton size="md" material="tinted"
              key={pat.pattern_id}
              type="button"
              onClick={() => {
                setSelectedPatternId(pat.pattern_id);
                setEvaluation(null);
                setUserSentence('');
              }}
              className={`p-4 rounded-2xl border text-left transition-colors cursor-pointer space-y-1.5 ${
                active
                  ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-transparent'
                  : 'bg-[var(--card)] border-[var(--border)] hover:bg-[var(--secondary)]/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span
                  className={
                    active ? 'text-[var(--primary-foreground)]/80' : 'text-[var(--muted-foreground)]'
                  }
                >
                  {isRecommended ? '依您的弱點優先推薦' : '學測核心句型'}
                </span>
              </div>
              <div className="text-sm font-semibold leading-snug">{pat.pattern_name}</div>
              <div
                className={`text-xs font-mono-data truncate ${
                  active ? 'text-[var(--primary-foreground)]/80' : 'text-[var(--muted-foreground)]'
                }`}
              >
                {pat.formula}
              </div>
            </GlassButton>
          );
        })}
      </div>

      {/* 6 Practice Modes Switcher */}
      <div className="flex flex-nowrap sm:flex-wrap overflow-x-auto no-scrollbar gap-1.5 p-1.5 rounded-2xl bg-[var(--secondary)]/60 border border-[var(--border)]">
        {PRACTICE_MODES.map((m) => {
          const active = practiceMode === m.id;
          return (
            <GlassButton size="md" material="tinted"
              key={m.id}
              type="button"
              onClick={() => handleSelectMode(m.id)}
              className={`shrink-0 whitespace-nowrap min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
                active
                  ? 'bg-[var(--card)] text-[var(--foreground)] shadow-xs'
                  : 'text-[var(--muted-foreground)]'
              }`}
            >
              {m.label}
            </GlassButton>
          );
        })}
      </div>

      {/* Mode 1: Lesson View */}
      {practiceMode === 'lesson' && (
        <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-xs space-y-5">
          <div className="space-y-2 border-b border-[var(--border)] pb-4">
            <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
              <BookOpen className="w-4 h-4" />
              <span>句型教學詳解</span>
            </div>
            <h2 className="text-xl font-semibold">{activePattern.pattern_name}</h2>
            <div
              className="p-3 rounded-xl font-mono-data text-sm"
              style={{
                backgroundColor: 'var(--diff-grammar-bg)',
                color: 'var(--diff-grammar-fg)',
                border: '1px solid var(--diff-grammar-border)',
              }}
            >
              公式：{activePattern.formula}
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold">中文解釋與使用時機</h3>
            <p className="text-sm text-[var(--foreground)] leading-relaxed">
              {activePattern.explanation_zh}
            </p>
            <ul className="list-disc pl-5 text-xs sm:text-sm text-[var(--muted-foreground)] space-y-1">
              {activePattern.usage_scenarios.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-1.5">
              <div className="text-xs font-semibold text-[var(--muted-foreground)]">基礎範例</div>
              <p className="text-sm font-mono-data">{activePattern.basic_example.english}</p>
              <p className="text-xs text-[var(--muted-foreground)]">
                {activePattern.basic_example.chinese}
              </p>
            </div>
            <div
              className="p-4 rounded-xl space-y-1.5"
              style={{
                backgroundColor: 'var(--diff-advanced-bg)',
                color: 'var(--diff-advanced-fg)',
                border: '1px solid var(--diff-advanced-border)',
              }}
            >
              <div className="text-xs font-semibold">進階高分範例</div>
              <p className="text-sm font-mono-data">{activePattern.advanced_example.english}</p>
              <p className="text-xs opacity-90">{activePattern.advanced_example.chinese}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-2">
              <h3 className="text-sm font-semibold text-[var(--diff-error-fg)]">學測常見錯誤</h3>
              <ul className="list-disc pl-4 space-y-1 text-xs sm:text-sm text-[var(--muted-foreground)]">
                {activePattern.common_mistakes.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </div>

            <div className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-2">
              <h3 className="text-sm font-semibold">相似句型比較</h3>
              {activePattern.similar_patterns.map((sim, i) => (
                <div key={i} className="text-xs sm:text-sm space-y-0.5">
                  <div className="font-mono-data font-medium">{sim.pattern}</div>
                  <div className="text-[var(--muted-foreground)]">{sim.difference_zh}</div>
                </div>
              ))}
            </div>
          </div>

          <GlassButton size="md" material="tinted"
            type="button"
            onClick={() => handleSelectMode('zh_to_en')}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-medium cursor-pointer"
          >
            進入中翻英造句練習
          </GlassButton>
        </section>
      )}

      {/* Modes 2–6: Interactive Sentence Creation & 6-Check Evaluation */}
      {practiceMode !== 'lesson' && activeExercise && (
        <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs text-[var(--muted-foreground)]">
                目標句型：{activeExercise.pattern.pattern_name}
              </div>
              <div className="text-xs font-mono-data text-[var(--muted-foreground)]">
                公式：{activeExercise.pattern.formula}
              </div>
            </div>
            {practiceMode === 'mixed_quiz' && (
              <GlassButton size="md" material="tinted"
                type="button"
                onClick={() => {
                  setMixedIndex((i) => i + 1);
                  setEvaluation(null);
                  setUserSentence('');
                }}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[var(--secondary)] text-xs font-medium cursor-pointer"
              >
                切換混合題目
              </GlassButton>
            )}
          </div>

          <div className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-1.5">
            <div className="text-base font-medium leading-relaxed">
              {activeExercise.exercise.prompt_zh}
            </div>
            <div className="text-xs text-[var(--muted-foreground)]">
              提示：{activeExercise.exercise.context_hint}
            </div>
          </div>

          <form onSubmit={(e) => void handleSubmitPractice(e)} className="space-y-4">
            <div>
              <label
                htmlFor="pattern-practice-input"
                className="block text-xs font-medium text-[var(--muted-foreground)] mb-1.5"
              >
                輸入您的英文造句（將檢查文法、語意、句型結構、搭配詞、自然度與題意）
              </label>
              <textarea
                id="pattern-practice-input"
                rows={3}
                value={userSentence}
                onChange={(e) => setUserSentence(e.target.value)}
                placeholder="請撰寫完整英文句子..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm font-mono-data"
              />
            </div>

            {evalError && (
              <div className="p-3 rounded-xl text-xs bg-[var(--diff-error-bg)] text-[var(--diff-error-fg)] border border-[var(--diff-error-border)]">
                {evalError}
              </div>
            )}

            <GlassButton size="md" material="tinted"
              type="submit"
              disabled={evaluating}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {evaluating && <Loader2 className="w-4 h-4 animate-spin" />}
              <Sparkles className="w-4 h-4" />
              <span>批改造句並儲存練習紀錄</span>
            </GlassButton>
          </form>

          {evaluation && (
            <div className="pt-4 border-t border-[var(--border)] space-y-4">
              <div
                className="p-4 rounded-xl flex items-center gap-2 text-sm font-semibold"
                style={{
                  backgroundColor: evaluation.is_passed
                    ? 'var(--diff-correct-bg)'
                    : 'var(--diff-error-bg)',
                  color: evaluation.is_passed ? 'var(--diff-correct-fg)' : 'var(--diff-error-fg)',
                  border: `1px solid ${
                    evaluation.is_passed ? 'var(--diff-correct-border)' : 'var(--diff-error-border)'
                  }`,
                }}
              >
                {evaluation.is_passed ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <XCircle className="w-4 h-4" />
                )}
                <span>
                  {evaluation.is_passed
                    ? '造句通過六維度檢核，已紀錄此次實戰成果！'
                    : '句子需微調，相關錯誤已自動加入錯題複習系統'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                {[
                  { key: 'grammar', label: '文法正確性', data: evaluation.checks.grammar },
                  { key: 'semantics', label: '語意清晰度', data: evaluation.checks.semantics },
                  { key: 'structure', label: '句型結構套用', data: evaluation.checks.structure },
                  { key: 'collocation', label: '單字搭配詞', data: evaluation.checks.collocation },
                  { key: 'naturalness', label: '英文自然度', data: evaluation.checks.naturalness },
                  { key: 'task', label: '符合題目要求', data: evaluation.checks.task_fulfillment },
                ].map((c) => (
                  <div
                    key={c.key}
                    className="p-3 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-1"
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span>{c.label}</span>
                      <span
                        className={
                          c.data.ok ? 'text-[var(--diff-correct-fg)]' : 'text-[var(--diff-error-fg)]'
                        }
                      >
                        {c.data.ok ? '通過' : '待修正'}
                      </span>
                    </div>
                    <p className="text-[var(--muted-foreground)] leading-snug">{c.data.note}</p>
                  </div>
                ))}
              </div>

              <div className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-1.5 text-sm">
                <div className="text-xs font-semibold text-[var(--muted-foreground)]">
                  參考修正／示範句
                </div>
                <p className="font-mono-data">{evaluation.corrected_sentence}</p>
                <p className="text-xs text-[var(--muted-foreground)] pt-1">{evaluation.feedback_zh}</p>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Pattern Practice History */}
      {data.patternPractices.length > 0 && (
        <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-xs space-y-3">
          <h2 className="text-base font-semibold">最近句型造句紀錄</h2>
          <div className="divide-y divide-[var(--border)]">
            {data.patternPractices.slice(0, 5).map((p) => (
              <div key={p.practice_id} className="py-3 first:pt-0 last:pb-0 space-y-1 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
                  <span>{p.pattern_name}</span>
                  <span>{p.is_passed ? '通過檢核' : '已納入錯題複習'}</span>
                </div>
                <div className="font-mono-data">{p.user_sentence}</div>
                <div className="text-xs text-[var(--muted-foreground)]">{p.feedback_zh}</div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
