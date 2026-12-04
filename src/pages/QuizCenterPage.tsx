import React, { useMemo, useState } from 'react';
import { CheckCircle2, Loader2, Sparkles, XCircle } from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import { requestGeneratedQuizItem } from '../lib/apiClient';
import { SentenceDiffView } from '../components/SentenceDiffView';
import { ERROR_CATEGORY_LABELS_ZH, MistakeRecord, NavPageId, QuizMode } from '../types/domain';

interface QuizCenterPageProps {
  onNavigate: (page: NavPageId) => void;
}

const QUIZ_MODES: Array<{ id: QuizMode; label: string; desc: string }> = [
  { id: 'translation', label: '1. 中翻英自寫', desc: '只看中文題意，自行翻譯成完整英文' },
  { id: 'typing_correction', label: '2. 錯誤句打字訂正', desc: '重新輸入正確的英文句子' },
  { id: 'error_detection', label: '3. 找錯偵錯', desc: '從原句中點選或找出錯誤片段' },
  { id: 'new_application', label: '4. 全新語境應用', desc: '以相同文法觀念撰寫全新情境句子' },
  { id: 'multiple_choice', label: '5. 文法選擇題', desc: '辨識正確文法選項（不單獨作為掌握標準）' },
];

function cleanCompare(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/[.,!?;:"'()]/g, '')
    .replace(/\s+/g, ' ');
}

function buildFallbackNewContextPrompt(m: MistakeRecord): {
  prompt_zh: string;
  prompt_en_stem: string;
  options: string[];
  correct_answer: string;
  explanation_zh: string;
} {
  const cat = m.error_category;
  if (cat === 'Tense Error') {
    return {
      prompt_zh: '請用過去式翻譯此全新情境：這位科學家去年在國際會議上發表了一項突破性研究。',
      prompt_en_stem: 'The scientist ____ a groundbreaking study at the international conference last year.',
      options: ['published', 'has published', 'publishes', 'is publishing'],
      correct_answer: 'The scientist published a groundbreaking study at the international conference last year.',
      explanation_zh: '句尾出現明確過去時間 last year，必須使用簡單過去式 published。',
    };
  }
  if (cat === 'Article Error') {
    return {
      prompt_zh: '請注意冠詞用法並翻譯：在現代社會中，誠實的溝通是建立信任的重要關鍵。',
      prompt_en_stem: 'In modern society, honest communication is ____ essential key to building trust.',
      options: ['an', 'a', 'the', '(不填冠詞)'],
      correct_answer: 'In modern society, honest communication is an essential key to building trust.',
      explanation_zh: 'essential 為母音開頭的單數可數名詞片語修飾語，須搭配不定冠詞 an。',
    };
  }
  if (cat === 'Subject-Verb Agreement') {
    return {
      prompt_zh: '請注意主詞動詞一致性並翻譯：除了閱讀課本之外，定期複習錯誤筆記也能提升學習效率。',
      prompt_en_stem: 'In addition to reading textbooks, reviewing mistake notes regularly ____ learning efficiency.',
      options: ['improves', 'improve', 'improving', 'have improved'],
      correct_answer: 'In addition to reading textbooks, reviewing mistake notes regularly improves learning efficiency.',
      explanation_zh: '動名詞片語 reviewing mistake notes regularly 作主詞時視為單數，動詞須用 improves。',
    };
  }
  return {
    prompt_zh: `請套用「${ERROR_CATEGORY_LABELS_ZH[cat] ?? cat}」文法規則翻譯新情境：透過持續練習，高中生能培養解決跨領域問題的能力。`,
    prompt_en_stem: 'Through consistent practice, high school students can ____ the ability to solve interdisciplinary problems.',
    options: ['develop', 'developing', 'developed', 'to develop'],
    correct_answer:
      'Through consistent practice, high school students can develop the ability to solve interdisciplinary problems.',
    explanation_zh: m.grammar_rule || m.error_explanation,
  };
}

export const QuizCenterPage: React.FC<QuizCenterPageProps> = ({ onNavigate }) => {
  const { authMode, data, recordQuizResult } = useAppState();
  const [mode, setMode] = useState<QuizMode>('typing_correction');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [answerInput, setAnswerInput] = useState('');
  const [selectedOption, setSelectedOption] = useState('');
  const [startedAtMs, setStartedAtMs] = useState<number>(() => Date.now());
  const [aiItemLoading, setAiItemLoading] = useState(false);
  const [aiGeneratedPrompt, setAiGeneratedPrompt] = useState<{
    prompt_zh: string;
    prompt_en_stem: string;
    options: string[];
    correct_answer: string;
    explanation_zh: string;
  } | null>(null);

  const [submissionResult, setSubmissionResult] = useState<{
    isCorrect: boolean;
    userAnswer: string;
    correctAnswer: string;
    explanationZh: string;
    masteryBefore: number;
    masteryAfter: number;
    delta: number;
    intervalDays: number;
  } | null>(null);

  const sortedMistakes = useMemo(() => {
    return [...data.mistakes].sort((a, b) => a.mastery_level - b.mastery_level);
  }, [data.mistakes]);

  const activeMistake = sortedMistakes[selectedIndex % Math.max(1, sortedMistakes.length)] ?? null;

  const fallbackMcq = useMemo(() => {
    if (!activeMistake) return null;
    const base = buildFallbackNewContextPrompt(activeMistake);
    const correctSeg = activeMistake.corrected_segment || base.options[0];
    const wrongSeg = activeMistake.original_segment;
    const opts =
      mode === 'multiple_choice' && wrongSeg && wrongSeg !== correctSeg
        ? [correctSeg, wrongSeg, `${correctSeg}ed`, `to ${correctSeg}`].slice(0, 4)
        : base.options;
    return { ...base, options: Array.from(new Set(opts)) };
  }, [activeMistake, mode]);

  const activePromptData = aiGeneratedPrompt ?? fallbackMcq;

  const handleSelectMode = (nextMode: QuizMode) => {
    setMode(nextMode);
    setSubmissionResult(null);
    setAnswerInput('');
    setSelectedOption('');
    setAiGeneratedPrompt(null);
    setStartedAtMs(Date.now());
  };

  const handleGenerateAiNewContext = async () => {
    if (!activeMistake || authMode !== 'firebase') return;
    setAiItemLoading(true);
    try {
      const generated = await requestGeneratedQuizItem({
        mistake: activeMistake as unknown as Record<string, unknown>,
        quiz_mode: mode === 'multiple_choice' ? 'multiple_choice' : 'new_application',
      });
      setAiGeneratedPrompt(generated);
      setStartedAtMs(Date.now());
    } catch {
      setAiGeneratedPrompt(null);
    } finally {
      setAiItemLoading(false);
    }
  };

  const handleSubmitAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMistake) return;

    const elapsed = Date.now() - startedAtMs;
    let userAnswer = answerInput.trim();
    let correctAnswer = activeMistake.corrected_text;
    let promptText = activeMistake.chinese_meaning;
    let explanationZh = activeMistake.error_explanation;
    let isCorrect = false;

    if (mode === 'translation' || mode === 'typing_correction') {
      if (!userAnswer) return;
      isCorrect =
        cleanCompare(userAnswer) === cleanCompare(activeMistake.corrected_text) ||
        cleanCompare(userAnswer) === cleanCompare(activeMistake.advanced_text);
    } else if (mode === 'error_detection') {
      if (!userAnswer) return;
      correctAnswer = activeMistake.original_segment || activeMistake.original_text;
      promptText = `找出句中錯誤處：${activeMistake.original_text}`;
      isCorrect =
        cleanCompare(userAnswer).includes(cleanCompare(correctAnswer)) ||
        cleanCompare(correctAnswer).includes(cleanCompare(userAnswer));
    } else if (mode === 'new_application') {
      if (!userAnswer || !activePromptData) return;
      promptText = activePromptData.prompt_zh;
      correctAnswer = activePromptData.correct_answer;
      explanationZh = activePromptData.explanation_zh;
      // Check structural + key grammar fit
      const normUser = cleanCompare(userAnswer);
      const normTarget = cleanCompare(correctAnswer);
      const targetWords = normTarget.split(' ').filter((w) => w.length > 3);
      const overlap = targetWords.filter((w) => normUser.includes(w)).length;
      isCorrect = normUser === normTarget || overlap >= Math.max(3, Math.floor(targetWords.length * 0.55));
    } else if (mode === 'multiple_choice') {
      if (!selectedOption || !activePromptData) return;
      userAnswer = selectedOption;
      correctAnswer = activePromptData.options[0];
      promptText = activePromptData.prompt_en_stem;
      explanationZh = activePromptData.explanation_zh;
      isCorrect = cleanCompare(selectedOption) === cleanCompare(correctAnswer);
    }

    const masteryBefore = activeMistake.mastery_level;
    const res = await recordQuizResult({
      mistake: activeMistake,
      quizMode: mode,
      promptText,
      userAnswer,
      correctAnswer,
      isCorrect,
      responseTimeMs: elapsed,
      explanationZh,
    });

    setSubmissionResult({
      isCorrect,
      userAnswer,
      correctAnswer,
      explanationZh,
      masteryBefore,
      masteryAfter: res.updatedMistake.mastery_level,
      delta: res.masteryDelta,
      intervalDays: res.intervalDays,
    });
  };

  const handleNextQuestion = () => {
    setSelectedIndex((i) => i + 1);
    setAnswerInput('');
    setSelectedOption('');
    setSubmissionResult(null);
    setAiGeneratedPrompt(null);
    setStartedAtMs(Date.now());
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-serif-display text-2xl sm:text-3xl font-semibold tracking-tight">
          五合一智慧測驗中心
        </h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          透過中翻英自寫、打字訂正、找錯偵錯、全新語境應用與文法選擇五種測驗，真正檢驗文法遷移力
        </p>
      </div>

      {/* Mode Selector */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {QUIZ_MODES.map((m) => {
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => handleSelectMode(m.id)}
              className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                active
                  ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-transparent'
                  : 'bg-[var(--card)] border-[var(--border)] hover:bg-[var(--secondary)]/50'
              }`}
            >
              <div className="text-xs sm:text-sm font-semibold whitespace-nowrap truncate">{m.label}</div>
              <div
                className={`mt-1 text-[11px] leading-snug ${
                  active ? 'text-[var(--primary-foreground)]/80' : 'text-[var(--muted-foreground)]'
                }`}
              >
                {m.desc}
              </div>
            </button>
          );
        })}
      </div>

      {!activeMistake ? (
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-8 text-center space-y-3">
          <p className="text-sm text-[var(--muted-foreground)]">
            錯題資料庫尚無題目可供測驗，請先上傳或匯入批改紀錄。
          </p>
          <button
            type="button"
            onClick={() => onNavigate('ai-correction')}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-medium cursor-pointer"
          >
            前往 AI 批改中心
          </button>
        </div>
      ) : (
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
            <span>
              第 {(selectedIndex % sortedMistakes.length) + 1} / {sortedMistakes.length} 題 ·{' '}
              {ERROR_CATEGORY_LABELS_ZH[activeMistake.error_category] ?? activeMistake.error_category}
            </span>
            <span className="font-mono-data">目前掌握度：{activeMistake.mastery_level}%</span>
          </div>

          <form onSubmit={(e) => void handleSubmitAnswer(e)} className="space-y-4">
            {/* Prompt Box per mode */}
            {mode === 'translation' && (
              <div className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-2">
                <div className="text-xs text-[var(--muted-foreground)]">看中文翻譯成英文</div>
                <div className="text-base font-medium">{activeMistake.chinese_meaning}</div>
              </div>
            )}

            {mode === 'typing_correction' && (
              <div className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-2">
                <div className="text-xs text-[var(--muted-foreground)]">
                  請重新輸入正確的英文句子（提示題意：{activeMistake.chinese_meaning}）
                </div>
                <div className="text-sm font-mono-data text-[var(--diff-error-fg)]">
                  待訂正原句：{activeMistake.original_text}
                </div>
              </div>
            )}

            {mode === 'error_detection' && (
              <div className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-3">
                <div className="text-xs text-[var(--muted-foreground)]">
                  請點選或輸入下列英文句子中有錯誤的單字／片語
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeMistake.original_text.split(/\s+/).map((word, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        setAnswerInput((prev) => (prev ? `${prev} ${word}` : word))
                      }
                      className="min-h-[40px] px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)] text-sm font-mono-data hover:bg-[var(--secondary)] cursor-pointer"
                    >
                      {word}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(mode === 'new_application' || mode === 'multiple_choice') && activePromptData && (
              <div className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-[var(--muted-foreground)]">
                    {mode === 'new_application'
                      ? '全新語境應用挑戰（測試相同文法觀念）'
                      : '文法選擇題（輔助辨識）'}
                  </span>
                  {authMode === 'firebase' && (
                    <button
                      type="button"
                      onClick={() => void handleGenerateAiNewContext()}
                      disabled={aiItemLoading}
                      className="min-h-[40px] text-xs inline-flex items-center gap-1 underline cursor-pointer disabled:opacity-50"
                    >
                      {aiItemLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      AI 生成全新情境題
                    </button>
                  )}
                </div>
                <div className="text-base font-medium">
                  {mode === 'new_application'
                    ? activePromptData.prompt_zh
                    : activePromptData.prompt_en_stem}
                </div>
                {mode === 'multiple_choice' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    {(activePromptData.options ?? []).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setSelectedOption(opt)}
                        className={`min-h-[44px] px-4 py-2.5 rounded-xl border text-left text-sm font-mono-data cursor-pointer transition-colors ${
                          selectedOption === opt
                            ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-transparent'
                            : 'bg-[var(--card)] border-[var(--border)] hover:bg-[var(--secondary)]/60'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {mode !== 'multiple_choice' && (
              <div>
                <label
                  htmlFor="quiz-answer-input"
                  className="block text-xs font-medium text-[var(--muted-foreground)] mb-1.5"
                >
                  您的作答
                </label>
                <textarea
                  id="quiz-answer-input"
                  rows={3}
                  value={answerInput}
                  onChange={(e) => setAnswerInput(e.target.value)}
                  placeholder={
                    mode === 'error_detection'
                      ? '點擊上方單字或輸入句中的錯誤片段...'
                      : '請輸入完整英文句子...'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm font-mono-data"
                />
              </div>
            )}

            {!submissionResult && (
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-medium cursor-pointer"
              >
                提交作答並更新排程
              </button>
            )}
          </form>

          {submissionResult && (
            <div className="pt-4 border-t border-[var(--border)] space-y-4">
              <div
                className="p-4 rounded-xl flex flex-wrap items-center justify-between gap-3 text-sm"
                style={{
                  backgroundColor: submissionResult.isCorrect
                    ? 'var(--diff-correct-bg)'
                    : 'var(--diff-error-bg)',
                  color: submissionResult.isCorrect
                    ? 'var(--diff-correct-fg)'
                    : 'var(--diff-error-fg)',
                  border: `1px solid ${
                    submissionResult.isCorrect
                      ? 'var(--diff-correct-border)'
                      : 'var(--diff-error-border)'
                  }`,
                }}
              >
                <div className="flex items-center gap-2 font-semibold">
                  {submissionResult.isCorrect ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <XCircle className="w-4 h-4" />
                  )}
                  <span>{submissionResult.isCorrect ? '作答正確！' : '仍有改善空間，已加入重點複習'}</span>
                </div>
                <div className="font-mono-data text-xs">
                  掌握度 {submissionResult.masteryBefore}% → {submissionResult.masteryAfter}%（
                  {submissionResult.delta >= 0 ? `+${submissionResult.delta}` : submissionResult.delta}%）· 下次複習{' '}
                  {submissionResult.intervalDays < 1 ? '6 小時後' : `${submissionResult.intervalDays} 天後`}
                </div>
              </div>

              <SentenceDiffView
                originalText={submissionResult.userAnswer}
                correctedText={submissionResult.correctAnswer}
                grammarRule={activeMistake.grammar_rule}
                explanationZh={submissionResult.explanationZh}
              />

              <button
                type="button"
                onClick={handleNextQuestion}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--secondary)] text-sm font-medium cursor-pointer"
              >
                下一題
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
