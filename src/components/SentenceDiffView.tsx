import React from 'react';
import { computeWordDiff } from '../utils/diff';

interface SentenceDiffViewProps {
  originalText: string;
  correctedText: string;
  advancedText?: string;
  grammarRule?: string;
  explanationZh?: string;
  learningTip?: string;
  compact?: boolean;
}

export const SentenceDiffView: React.FC<SentenceDiffViewProps> = ({
  originalText = '',
  correctedText = '',
  advancedText,
  grammarRule,
  explanationZh,
  learningTip,
  compact = false,
}) => {
  const safeOriginal = typeof originalText === 'string' ? originalText : '';
  const safeCorrected = typeof correctedText === 'string' ? correctedText : '';
  const diff = computeWordDiff(safeOriginal, safeCorrected);

  return (
    <div className="space-y-3 text-sm leading-relaxed break-words">
      {/* Original with inline red/reorder markers */}
      <div className="space-y-1">
        <div className="text-xs font-medium text-[var(--muted-foreground)]">
          Original（保留您的原始作答）
        </div>
        <div className="p-3 rounded-xl bg-[var(--background)]/70 border border-[var(--border)] text-[var(--foreground)] leading-7">
          {diff.tokens.map((tok, idx) => {
            if (tok.kind === 'equal') {
              return <span key={idx}>{tok.originalText} </span>;
            }
            if (tok.kind === 'insert') {
              return (
                <span
                  key={idx}
                  className="inline-block px-1 mx-0.5 rounded text-xs font-mono-data border border-dashed"
                  style={{
                    borderColor: 'var(--diff-error-border)',
                    color: 'var(--diff-error-fg)',
                  }}
                  title="原文缺漏此處"
                >
                  [缺詞]
                </span>
              );
            }
            return (
              <span
                key={idx}
                className="inline-block px-1.5 py-0.5 mx-0.5 rounded-md font-medium line-through decoration-current/55 decoration-[1.5px]"
                style={{
                  backgroundColor: 'var(--diff-error-bg)',
                  color: 'var(--diff-error-fg)',
                  border: '1px solid var(--diff-error-border)',
                }}
              >
                {tok.originalText}
              </span>
            );
          })}
        </div>
      </div>

      {/* Basic Correction with inline green markers */}
      <div className="space-y-1">
        <div className="text-xs font-medium text-[var(--muted-foreground)]">
          Correction（基礎標準修正版）
        </div>
        <div className="p-3 rounded-xl bg-[var(--background)]/70 border border-[var(--border)] text-[var(--foreground)] leading-7">
          {diff.tokens.map((tok, idx) => {
            if (tok.kind === 'equal') {
              return <span key={idx}>{tok.correctedText} </span>;
            }
            if (tok.kind === 'delete') {
              return null;
            }
            return (
              <span
                key={idx}
                className="inline-block px-1.5 py-0.5 mx-0.5 rounded-md font-medium"
                style={{
                  backgroundColor: 'var(--diff-correct-bg)',
                  color: 'var(--diff-correct-fg)',
                  border: '1px solid var(--diff-correct-border)',
                }}
              >
                {tok.correctedText}
              </span>
            );
          })}
        </div>
      </div>

      {/* Advanced alternative expression (soft blue) */}
      {!compact &&
        typeof advancedText === 'string' &&
        advancedText.trim() !== '' &&
        advancedText.trim() !== safeCorrected.trim() && (
        <div className="space-y-1">
          <div className="text-xs font-medium text-[var(--muted-foreground)]">
            Advanced Alternative（進階自然表達版）
          </div>
          <div
            className="p-3 rounded-xl leading-7"
            style={{
              backgroundColor: 'var(--diff-advanced-bg)',
              color: 'var(--diff-advanced-fg)',
              border: '1px solid var(--diff-advanced-border)',
            }}
          >
            {advancedText}
          </div>
        </div>
      )}

      {/* Important Grammar rule (soft warm beige) */}
      {grammarRule && (
        <div
          className="p-3 rounded-xl text-xs sm:text-sm leading-relaxed"
          style={{
            backgroundColor: 'var(--diff-grammar-bg)',
            color: 'var(--diff-grammar-fg)',
            border: '1px solid var(--diff-grammar-border)',
          }}
        >
          <span className="font-semibold">重要文法：</span>
          {grammarRule}
        </div>
      )}

      {/* Explanation & Tip (taupe note text) */}
      {(explanationZh || learningTip) && (
        <div className="space-y-1 text-xs sm:text-sm" style={{ color: 'var(--diff-note-fg)' }}>
          {explanationZh && (
            <p className="leading-relaxed">
              <span className="font-medium text-[var(--foreground)]">修改說明：</span>
              {explanationZh}
            </p>
          )}
          {!compact && learningTip && (
            <p className="leading-relaxed">
              <span className="font-medium text-[var(--foreground)]">學習提醒：</span>
              {learningTip}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
