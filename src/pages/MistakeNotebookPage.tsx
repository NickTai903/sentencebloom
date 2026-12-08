import { GlassButtonGroup, GlassButtonGroupItem, GlassButton } from '@/components/liquid-glass';
import React, { useMemo, useState } from 'react';
import { BookOpen, Layers, Plus, Search, Trash2 } from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import { SentenceDiffView } from '../components/SentenceDiffView';
import {
  ERROR_CATEGORIES,
  ERROR_CATEGORY_LABELS_ZH,
  NavPageId,
  SOURCE_TYPE_LABELS_ZH,
  SourceType,
} from '../types/domain';

interface MistakeNotebookPageProps {
  onNavigate: (page: NavPageId) => void;
}

export const MistakeNotebookPage: React.FC<MistakeNotebookPageProps> = ({ onNavigate }) => {
  const { data, deleteMistake, saveCorrectionResult } = useAppState();
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | SourceType>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'mistakes' | 'groups' | 'essays'>('mistakes');

  // Manual entry modal state
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualQuestion, setManualQuestion] = useState('');
  const [manualOriginal, setManualOriginal] = useState('');
  const [manualCorrected, setManualCorrected] = useState('');
  const [manualCategory, setManualCategory] = useState<string>(ERROR_CATEGORIES[0]);
  const [manualExplanation, setManualExplanation] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  const filteredMistakes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.mistakes.filter((m) => {
      if (sourceFilter !== 'all' && m.source_type !== sourceFilter) return false;
      if (categoryFilter !== 'all' && m.error_category !== categoryFilter) return false;
      if (statusFilter !== 'all' && m.review_status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.original_text.toLowerCase().includes(q) ||
        m.corrected_text.toLowerCase().includes(q) ||
        m.chinese_meaning.toLowerCase().includes(q) ||
        m.error_explanation.toLowerCase().includes(q)
      );
    });
  }, [data.mistakes, searchQuery, sourceFilter, categoryFilter, statusFilter]);

  const handleSaveManualEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualError(null);
    if (!manualOriginal.trim() || !manualCorrected.trim() || !manualExplanation.trim()) {
      setManualError('請填寫原始英文句子、正確修改句以及錯誤說明。');
      return;
    }
    await saveCorrectionResult({
      sourceType: 'manual_entry',
      payload: {
        question_text: manualQuestion.trim() || '手動建立錯題紀錄',
        original_answer: manualOriginal.trim(),
        ocr_confidence: 1,
        is_fully_correct: false,
        grading: {
          estimated_score: null,
          max_score: null,
          reasoning: ['手動建立的錯題紀錄'],
          gsat_reference_answer: manualCorrected.trim(),
        },
        basic_correction: manualCorrected.trim(),
        advanced_correction: manualCorrected.trim(),
        errors: [
          {
            error_id: `manual_${Date.now()}`,
            original_segment: manualOriginal.trim(),
            corrected_segment: manualCorrected.trim(),
            error_category: manualCategory,
            explanation_zh: manualExplanation.trim(),
            grammar_rule: manualExplanation.trim(),
            learning_tip: '搭配測驗中心手打與新語境應用練習。',
            examples: [],
            confidence: 1,
          },
        ],
        overall_feedback: manualExplanation.trim(),
      },
    });
    setManualQuestion('');
    setManualOriginal('');
    setManualCorrected('');
    setManualExplanation('');
    setShowManualForm(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-serif-display text-2xl sm:text-3xl font-semibold tracking-tight">
            統一錯誤筆記資料庫
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            彙整學測翻譯、Cool English 作文、Gemini 匯入與新句型實戰的獨立錯誤紀錄
          </p>
        </div>

        <GlassButton size="md" material="tinted"
          type="button"
          onClick={() => setShowManualForm((v) => !v)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-medium inline-flex items-center gap-2 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>手動新增錯題</span>
        </GlassButton>
      </div>

      {showManualForm && (
        <form
          onSubmit={(e) => void handleSaveManualEntry(e)}
          className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 space-y-4 shadow-xs"
        >
          <h2 className="text-base font-semibold">手動建立錯誤知識點</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--muted-foreground)] mb-1">
                中文題意（選填）
              </label>
              <input
                type="text"
                value={manualQuestion}
                onChange={(e) => setManualQuestion(e.target.value)}
                placeholder="例如：儘管天氣不好，我們仍如期出發。"
                className="w-full px-3.5 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--muted-foreground)] mb-1">
                錯誤文法分類
              </label>
              <select
                value={manualCategory}
                onChange={(e) => setManualCategory(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
              >
                {ERROR_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {ERROR_CATEGORY_LABELS_ZH[cat] ?? cat} ({cat})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--muted-foreground)] mb-1">
                原始英文句子
              </label>
              <textarea
                rows={2}
                value={manualOriginal}
                onChange={(e) => setManualOriginal(e.target.value)}
                placeholder="Although the weather was bad, but we still set off."
                className="w-full px-3.5 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm font-mono-data"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--muted-foreground)] mb-1">
                正確修改句
              </label>
              <textarea
                rows={2}
                value={manualCorrected}
                onChange={(e) => setManualCorrected(e.target.value)}
                placeholder="Although the weather was bad, we still set off."
                className="w-full px-3.5 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm font-mono-data"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--muted-foreground)] mb-1">
              中文錯誤原因與文法規則
            </label>
            <textarea
              rows={2}
              value={manualExplanation}
              onChange={(e) => setManualExplanation(e.target.value)}
              placeholder="英文從屬連接詞 although 與對等連接詞 but 不可同時出現於同一句中。"
              className="w-full px-3.5 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
            />
          </div>

          {manualError && (
            <div className="text-xs text-[var(--diff-error-fg)]">{manualError}</div>
          )}

          <GlassButtonGroup aria-label="錯題表單" size="md" className="max-w-full bg-[var(--secondary)] text-[var(--foreground)]">
            <GlassButtonGroupItem
              type="submit"
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-medium cursor-pointer"
            >
              儲存錯題
            </GlassButtonGroupItem>
            <GlassButtonGroupItem
              type="button"
              onClick={() => setShowManualForm(false)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--border)] text-sm cursor-pointer"
            >
              取消
            </GlassButtonGroupItem>
          </GlassButtonGroup>
        </form>
      )}

      {/* Sub-view switcher */}
      <div
        role="tablist"
        aria-label="錯題檢視切換"
        className="flex flex-nowrap overflow-x-auto no-scrollbar items-center gap-1.5 p-1.5 rounded-2xl bg-[var(--secondary)]/60 border border-[var(--border)] w-full sm:w-fit"
      >
        {[
          { id: 'mistakes' as const, label: `全部錯題 (${data.mistakes.length})` },
          { id: 'groups' as const, label: `跨題型弱點群組 (${data.mistakeGroups.length})` },
          { id: 'essays' as const, label: `Cool English 作文庫 (${data.essays.length})` },
        ].map((v) => (
          <GlassButton size="md" material="tinted"
            key={v.id}
            type="button"
            role="tab"
            aria-selected={viewMode === v.id}
            onClick={() => setViewMode(v.id)}
            className={`shrink-0 whitespace-nowrap min-h-[44px] px-3.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
              viewMode === v.id
                ? 'bg-[var(--card)] text-[var(--foreground)] shadow-xs'
                : 'text-[var(--muted-foreground)]'
            }`}
          >
            {v.label}
          </GlassButton>
        ))}
      </div>

      {/* View 1: All Individual Mistakes */}
      {viewMode === 'mistakes' && (
        <div className="space-y-4">
          {/* Filters */}
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]" />
              <input
                type="search"
                aria-label="搜尋錯題"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜尋原文、中文或文法說明..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
              />
            </div>

            <select
              aria-label="依資料來源篩選"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as 'all' | SourceType)}
              className="min-h-[42px] px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
            >
              <option value="all">所有資料來源</option>
              {(Object.keys(SOURCE_TYPE_LABELS_ZH) as SourceType[]).map((s) => (
                <option key={s} value={s}>
                  {SOURCE_TYPE_LABELS_ZH[s]}
                </option>
              ))}
            </select>

            <select
              aria-label="依錯誤類型篩選"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="min-h-[42px] px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
            >
              <option value="all">所有錯誤分類</option>
              {ERROR_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {ERROR_CATEGORY_LABELS_ZH[cat] ?? cat}
                </option>
              ))}
            </select>

            <select
              aria-label="依複習狀態篩選"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-[42px] px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
            >
              <option value="all">所有掌握狀態</option>
              <option value="new">尚未練習 (New)</option>
              <option value="learning">學習中 (Learning)</option>
              <option value="reviewing">鞏固複習中 (Reviewing)</option>
              <option value="mastered">已掌握 (Mastered)</option>
            </select>
          </div>

          {filteredMistakes.length === 0 ? (
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-8 text-center space-y-3">
              <BookOpen className="w-8 h-8 mx-auto text-[var(--muted-foreground)]" />
              <p className="text-sm text-[var(--muted-foreground)]">
                {data.mistakes.length === 0
                  ? '目前錯題資料庫為空，請先前往「AI 批改中心」建立或匯入錯題。'
                  : '沒有符合目前篩選條件的錯題紀錄。'}
              </p>
              {data.mistakes.length === 0 && (
                <GlassButton size="md" material="tinted"
                  type="button"
                  onClick={() => onNavigate('ai-correction')}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-medium cursor-pointer"
                >
                  前往 AI 批改中心
                </GlassButton>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {filteredMistakes.map((m) => (
                <article
                  key={m.mistake_id}
                  className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 sm:p-6 shadow-xs space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
                        <span>{SOURCE_TYPE_LABELS_ZH[m.source_type]}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-[var(--foreground)]">
                          {ERROR_CATEGORY_LABELS_ZH[m.error_category] ?? m.error_category}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-data">掌握度 {m.mastery_level}%</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-data">錯誤次數 {m.mistake_count}</span>
                      </div>
                      <h3 className="text-sm sm:text-base font-medium">{m.chinese_meaning}</h3>
                    </div>

                    <GlassButton size="md" material="tinted"
                      type="button"
                      onClick={() => void deleteMistake(m.mistake_id)}
                      aria-label={`刪除錯題 ${m.mistake_id}`}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--destructive)] cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </GlassButton>
                  </div>

                  <SentenceDiffView
                    originalText={m.original_text}
                    correctedText={m.corrected_text}
                    advancedText={m.advanced_text}
                    grammarRule={m.grammar_rule}
                    explanationZh={m.error_explanation}
                    learningTip={m.learning_tip}
                  />

                  {m.example_sentences.length > 0 && (
                    <div className="pt-2 border-t border-[var(--border)] space-y-1 text-xs">
                      <div className="font-medium text-[var(--muted-foreground)]">延伸例句：</div>
                      {m.example_sentences.map((ex, i) => (
                        <div key={i} className="text-[var(--foreground)]">
                          <span className="font-mono-data">{ex.english}</span>
                          <span className="text-[var(--muted-foreground)] ml-2">{ex.chinese}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* View 2: Cross-Source Mistake Groups */}
      {viewMode === 'groups' && (
        <div className="space-y-4">
          {data.mistakeGroups.length === 0 ? (
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-8 text-center text-sm text-[var(--muted-foreground)]">
              累積錯題後，系統會自動將不同題目、翻譯與作文中的相同文法錯誤建立跨題關聯群組。
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.mistakeGroups.map((grp) => (
                <div
                  key={grp.group_id}
                  className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-xs space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-[var(--destructive)]" />
                      <h3 className="text-base font-semibold">{grp.title_zh}</h3>
                    </div>
                    <span className="font-mono-data text-xs text-[var(--muted-foreground)]">
                      {grp.mistake_ids.length} 筆紀錄 · 累計 {grp.total_occurrences} 次
                    </span>
                  </div>
                  <div className="text-xs text-[var(--muted-foreground)]">
                    關聯來源：{grp.source_types.map((s) => SOURCE_TYPE_LABELS_ZH[s]).join('、')}
                  </div>
                  <GlassButton size="md" material="tinted"
                    type="button"
                    onClick={() => {
                      setCategoryFilter(grp.error_category);
                      setViewMode('mistakes');
                    }}
                    className="min-h-[40px] inline-flex items-center text-xs font-medium underline cursor-pointer"
                  >
                    檢視此弱點的所有獨立紀錄
                  </GlassButton>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* View 3: Cool English Essay Records */}
      {viewMode === 'essays' && (
        <div className="space-y-4">
          {data.essays.length === 0 ? (
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm text-[var(--muted-foreground)]">
                尚未匯入 Cool English 作文紀錄。
              </p>
              <GlassButton size="md" material="tinted"
                type="button"
                onClick={() => onNavigate('ai-correction')}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-medium cursor-pointer"
              >
                前往匯入 Cool English 作文
              </GlassButton>
            </div>
          ) : (
            data.essays.map((essay) => (
              <article
                key={essay.essay_id}
                className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-xs space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold">{essay.title}</h3>
                    <div className="text-xs text-[var(--muted-foreground)]">
                      匯入日期：{essay.imported_at}
                      {essay.score_summary ? ` · ${essay.score_summary}` : ''}
                    </div>
                  </div>
                </div>
                <SentenceDiffView
                  originalText={essay.original_essay}
                  correctedText={essay.corrected_essay}
                  explanationZh={essay.comments || essay.raw_feedback}
                />
              </article>
            ))
          )}
        </div>
      )}
    </div>
  );
};
