import React, { useMemo, useRef, useState } from 'react';
import { Check, ChevronRight, FileCheck2, Languages, ScanText, Sparkles } from 'lucide-react';
import { GlassButton, GlassTabs } from '@/components/liquid-glass';
import { useAppState } from '../context/AppStateContext';
import { requestEvaluateQuizAnswer, requestGeneratedQuizItem } from '../lib/apiClient';
import { findErrorWordIndices, grammarQuestion, normalizeAnswer, splitTranslation } from '../utils/quizQuestions';
import type { MistakeRecord, NavPageId } from '../types/domain';

const modes = [
  { value: 'translation', label: '中翻英', icon: <Languages /> },
  { value: 'error_detection', label: '找錯', icon: <ScanText /> },
  { value: 'new_application', label: '應用', icon: <Sparkles /> },
  { value: 'multiple_choice', label: '選擇', icon: <FileCheck2 /> },
] as const;
type Mode = typeof modes[number]['value'];
type Question = { id: string; mistake: MistakeRecord; prompt: string; references?: string[]; correctIndices?: number[]; options?: string[]; correct?: string; explanation?: string; };

function buildQuestions(mistakes: MistakeRecord[], mode: Mode): Question[] {
  const seenSources = new Set<string>();
  return [...mistakes].sort((a, b) => a.mistake_id.localeCompare(b.mistake_id)).flatMap((mistake, index) => {
    const id = mistake.mistake_id;
    if (mode === 'translation') {
      const source = mistake.source_sentence_id || mistake.chinese_meaning.trim();
      if (seenSources.has(source)) return [];
      seenSources.add(source);
      return splitTranslation(mistake).map((part, position) => ({ ...part, mistake, id: `${id}:${position}` }));
    }
    if (mode === 'error_detection') {
      const prompt = mistake.original_text.trim();
      const correctIndices = findErrorWordIndices(prompt.split(/\s+/), mistake.original_segment);
      return correctIndices.length ? [{ id, mistake, prompt, correctIndices }] : [];
    }
    if (mode === 'multiple_choice') {
      const item = grammarQuestion(mistake, index);
      return [{ ...item, id, mistake, prompt: item.stem }];
    }
    const instruction = mistake.grammar_rule.trim();
    return [{ id, mistake, prompt: instruction ? `請運用這個規則寫一個全新的英文句子：${instruction}` : '請寫一個新的英文句子，展現你對這項文法的理解。' }];
  });
}

function QuestionCard({ question, mode, onNext }: { question: Question; mode: Mode; onNext: () => void }) {
  const { authMode, recordQuizResult } = useAppState();
  const [started, setStarted] = useState(Date.now);
  const [answer, setAnswer] = useState('');
  const [selected, setSelected] = useState<number[]>([]);
  const [choice, setChoice] = useState('');
  const [generated, setGenerated] = useState<Awaited<ReturnType<typeof requestGeneratedQuizItem>> | null>(null);
  const [feedback, setFeedback] = useState<{ accepted: boolean; corrected: string; explanation: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const operation = useRef(false);
  const prompt = generated?.prompt_zh || question.prompt;
  const words = question.prompt.split(/\s+/);
  const ready = mode === 'multiple_choice' ? Boolean(choice) : mode === 'error_detection' ? selected.length > 0 : Boolean(answer.trim());
  const ink = 'bg-[var(--primary)] text-[var(--primary-foreground)]';
  const pale = 'bg-[var(--secondary)] text-[var(--foreground)]';

  const generate = async () => {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    setError('');
    try {
      const item = await requestGeneratedQuizItem({ mistake: question.mistake as unknown as Record<string, unknown>, quiz_mode: 'new_application' });
      if (!item.prompt_zh.trim() || !item.correct_answer.trim()) throw new Error('這次沒有產生完整題目，請重試。');
      setGenerated(item);
      setAnswer('');
      setStarted(Date.now());
    } catch (e) {
      setError(e instanceof Error ? e.message : '產生題目失敗，請重試。');
    } finally {
      operation.current = false;
      setBusy(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (operation.current || !ready || feedback) return;
    operation.current = true;
    setBusy(true);
    setError('');
    const responseTimeMs = Date.now() - started;
    try {
      let userAnswer = answer.trim();
      let result: { accepted: boolean; corrected: string; explanation: string };
      if (mode === 'error_detection') {
        const correct = question.correctIndices ?? [];
        userAnswer = selected.map((i) => words[i]).join(' ');
        result = { accepted: selected.length === correct.length && correct.every((i) => selected.includes(i)),
          corrected: correct.map((i) => words[i]).join(' '), explanation: question.mistake.error_explanation };
      } else if (mode === 'multiple_choice') {
        userAnswer = choice;
        result = { accepted: choice === question.correct, corrected: question.correct ?? '', explanation: question.explanation ?? '' };
      } else {
        const references = generated ? [generated.correct_answer] : question.references ?? [];
        const match = references.find((reference) => normalizeAnswer(reference) === normalizeAnswer(userAnswer));
        if (match) result = { accepted: true, corrected: match, explanation: '這個答案符合題意。' };
        else {
          if (authMode !== 'firebase') throw new Error('登入 Google 後可評估其他合理寫法。你的作答已保留。');
          result = await requestEvaluateQuizAnswer({
            mode, prompt, answer: userAnswer,
            reference: references.join('\n'), rule: mode === 'new_application' ? question.mistake.grammar_rule : '',
          });
        }
      }
      await recordQuizResult({
        mistake: question.mistake, quizMode: mode, promptText: prompt, userAnswer, correctAnswer: result.corrected,
        isCorrect: result.accepted, responseTimeMs, explanationZh: result.explanation,
      });
      setFeedback(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : '作答未儲存，請重試。');
    } finally {
      operation.current = false;
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-5">
      {mode === 'error_detection' ? (
        <div className="space-y-3">
          <p className="text-sm text-[var(--muted-foreground)]">點選錯誤片段中的每個單字。再點一次可取消。</p>
          <div className="flex flex-wrap gap-2.5" aria-label="句子單字">
            {words.map((word, index) => {
              const checked = selected.includes(index);
              return <GlassButton key={index} size="md" material="tinted" disabled={busy || !!feedback}
                aria-pressed={checked} icon={checked ? <Check /> : undefined} className={checked ? ink : pale}
                onClick={() => setSelected((current) => current.includes(index)
                  ? current.filter((item) => item !== index) : [...current, index].sort((a, b) => a - b))}>{word}</GlassButton>;
            })}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="max-w-2xl whitespace-pre-line text-lg font-semibold">{prompt}</h2>
          {mode === 'new_application' && authMode === 'firebase' && !feedback &&
            <GlassButton size="md" material="tinted" className={pale} disabled={busy} icon={<Sparkles />} onClick={generate}>換成 AI 情境題</GlassButton>}
        </div>
      )}

      {mode === 'multiple_choice' && (
        <div className="grid gap-2.5 sm:grid-cols-2" aria-label="選項">
          {question.options?.map((option) => <GlassButton key={option} size="lg" material="tinted"
            aria-pressed={choice === option} disabled={busy || !!feedback}
            icon={choice === option ? <Check /> : undefined} className={choice === option ? ink : pale}
            onClick={() => setChoice(option)}>{option}</GlassButton>)}
        </div>
      )}

      {(mode === 'translation' || mode === 'new_application') &&
        <label className="block space-y-2 text-sm">
          <span>英文作答</span>
          <textarea rows={3} value={answer} onChange={(event) => setAnswer(event.target.value)} disabled={busy || !!feedback}
            className="w-full rounded-2xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-base" />
        </label>}

      {error && <p role="alert" className="text-sm text-[var(--destructive)]">{error}</p>}
      {feedback ? (
        <div role="status" className="space-y-3 border-t border-[var(--border)] pt-4">
          <p className="font-semibold">{feedback.accepted ? '答對了' : '再看一次這題'}</p>
          <p className="text-sm">{feedback.corrected}</p>
          <p className="text-sm text-[var(--muted-foreground)]">{feedback.explanation}</p>
          <GlassButton size="lg" material="tinted" className={ink} icon={<ChevronRight />} onClick={onNext}>下一題</GlassButton>
        </div>
      ) : (
        <GlassButton type="submit" size="lg" material="tinted" className="glass-confirm" disabled={!ready || busy}>
          {busy ? '處理中…' : mode === 'error_detection' ? '確認勾選' : '確認答案'}
        </GlassButton>
      )}
    </form>
  );
}

export function QuizCenterPage({ onNavigate }: { onNavigate: (page: NavPageId) => void }) {
  const { data } = useAppState();
  const [mode, setMode] = useState<Mode>('translation');
  const [index, setIndex] = useState(0);
  const questions = useMemo(() => buildQuestions(data.mistakes, mode), [data.mistakes, mode]);
  const activeIndex = index % Math.max(questions.length, 1);
  const question = questions[activeIndex];

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="text-3xl font-semibold">智慧測驗中心</h1>
      <GlassTabs size="lg" aria-label="測驗題型" value={mode}
        onValueChange={(next) => { setMode(next); setIndex(0); }}
        className="w-full sm:w-auto [&_[role=radio]]:flex-1 [&_[role=radio]]:px-2 sm:[&_[role=radio]]:px-4"
        options={modes} />
      <section className="space-y-5 rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 sm:p-6">
        {question ? <>
          <p className="text-sm text-[var(--muted-foreground)]">第 {activeIndex + 1} / {questions.length} 題</p>
          <QuestionCard key={`${mode}:${index}:${question.id}`} question={question} mode={mode} onNext={() => setIndex((value) => value + 1)} />
        </> : <>
          <p className="text-sm text-[var(--muted-foreground)]">目前沒有可用於這個題型的錯題。</p>
          <GlassButton size="lg" material="tinted" className="bg-[var(--primary)] text-[var(--primary-foreground)]"
            onClick={() => onNavigate('ai-correction')}>前往 AI 批改</GlassButton>
        </>}
      </section>
    </div>
  );
}
