import type {
  CoolEnglishParsedPayload,
  StructuredCorrectionPayload,
  StructuredErrorItem,
} from '../types/domain.ts';
import { ERROR_CATEGORIES } from '../types/domain.ts';

export const SCORE_PRACTICE_DISCLAIMER =
  'AI 練習參考分數（非正式學測大考閱卷標準，僅供自主複習參考）';

export function computeContentHash(text: string = ''): string {
  const normalized = (typeof text === 'string' ? text : String(text ?? ''))
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `sb_${(hash >>> 0).toString(16)}`;
}

export function normalizeErrorCategory(raw: string = ''): string {
  const cleaned = (typeof raw === 'string' ? raw : String(raw ?? '')).trim();
  const exact = ERROR_CATEGORIES.find((cat) => cat.toLowerCase() === cleaned.toLowerCase());
  if (exact) return exact;
  const lower = cleaned.toLowerCase();
  if (lower.includes('tense')) return 'Tense Error';
  if (lower.includes('article')) return 'Article Error';
  if (lower.includes('preposition')) return 'Preposition Error';
  if (lower.includes('spell')) return 'Spelling Error';
  if (lower.includes('agree') || lower.includes('sva')) return 'Subject-Verb Agreement';
  if (lower.includes('plural') || lower.includes('singular')) return 'Singular/Plural Error';
  if (lower.includes('word form') || lower.includes('part of speech')) return 'Word Form Error';
  if (lower.includes('relative')) return 'Relative Clause';
  if (lower.includes('structure') || lower.includes('clause')) return 'Sentence Structure';
  if (lower.includes('vocab') || lower.includes('word choice') || lower.includes('collocation')) {
    return 'Vocabulary Error';
  }
  if (lower.includes('chinglish') || lower.includes('chinese')) {
    return 'Chinese-English Translation Issue';
  }
  if (lower.includes('unnatural')) return 'Unnatural Expression';
  if (lower.includes('semantic') || lower.includes('meaning')) return 'Semantic Issue';
  return 'Grammar Error';
}

export function validateStructuredCorrection(raw: unknown): {
  valid: boolean;
  data?: StructuredCorrectionPayload;
  errors: string[];
} {
  const issues: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, errors: ['JSON 根節點必須是物件 (Object)。'] };
  }

  const obj = raw as Record<string, unknown>;
  const questionText = typeof obj.question_text === 'string' ? obj.question_text.trim() : '';
  const originalAnswer = typeof obj.original_answer === 'string' ? obj.original_answer.trim() : '';
  const basicCorrection = typeof obj.basic_correction === 'string' ? obj.basic_correction.trim() : '';
  const advancedCorrection =
    typeof obj.advanced_correction === 'string' && obj.advanced_correction.trim()
      ? obj.advanced_correction.trim()
      : basicCorrection;

  if (!originalAnswer) {
    issues.push('缺少 original_answer（使用者原始英文答案）。');
  }
  if (!basicCorrection) {
    issues.push('缺少 basic_correction（基礎標準修正句）。');
  }

  const ocrConfidence =
    typeof obj.ocr_confidence === 'number' && !Number.isNaN(obj.ocr_confidence)
      ? Math.max(0, Math.min(1, obj.ocr_confidence))
      : 1;

  const gradingRaw =
    obj.grading && typeof obj.grading === 'object' ? (obj.grading as Record<string, unknown>) : {};
  const estimatedScore =
    typeof gradingRaw.estimated_score === 'number' ? gradingRaw.estimated_score : null;
  const maxScore = typeof gradingRaw.max_score === 'number' ? gradingRaw.max_score : null;
  const reasoning = Array.isArray(gradingRaw.reasoning)
    ? gradingRaw.reasoning.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
    : [];
  const deductionReasons = Array.isArray(gradingRaw.deduction_reasons)
    ? gradingRaw.deduction_reasons.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
    : [];
  const priorityImprovements = Array.isArray(gradingRaw.priority_improvements)
    ? gradingRaw.priority_improvements.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
    : [];
  const gsatRef =
    typeof gradingRaw.gsat_reference_answer === 'string' && gradingRaw.gsat_reference_answer.trim()
      ? gradingRaw.gsat_reference_answer.trim()
      : basicCorrection;

  const rawErrors = Array.isArray(obj.errors) ? obj.errors : [];
  const validatedErrors: StructuredErrorItem[] = [];

  for (let i = 0; i < rawErrors.length; i++) {
    const item = rawErrors[i];
    if (!item || typeof item !== 'object') {
      issues.push(`errors[${i}] 格式錯誤，必須為物件。`);
      continue;
    }
    const errObj = item as Record<string, unknown>;
    const origSeg = typeof errObj.original_segment === 'string' ? errObj.original_segment.trim() : '';
    const corrSeg = typeof errObj.corrected_segment === 'string' ? errObj.corrected_segment.trim() : '';
    const explZh = typeof errObj.explanation_zh === 'string' ? errObj.explanation_zh.trim() : '';
    if (!explZh) {
      issues.push(`errors[${i}] 缺少 explanation_zh（中文錯誤說明）。`);
      continue;
    }

    const examples = Array.isArray(errObj.examples)
      ? errObj.examples
          .filter(
            (ex): ex is { english: string; chinese: string } =>
              Boolean(ex) &&
              typeof ex === 'object' &&
              typeof (ex as Record<string, unknown>).english === 'string' &&
              typeof (ex as Record<string, unknown>).chinese === 'string'
          )
          .slice(0, 5)
      : [];

    validatedErrors.push({
      error_id:
        typeof errObj.error_id === 'string' && errObj.error_id.trim()
          ? errObj.error_id.trim()
          : `err_${i + 1}`,
      original_segment: origSeg || originalAnswer,
      corrected_segment: corrSeg || basicCorrection,
      error_category: normalizeErrorCategory(
        typeof errObj.error_category === 'string' ? errObj.error_category : 'Grammar Error'
      ),
      sub_category: typeof errObj.sub_category === 'string' ? errObj.sub_category.trim() : '',
      explanation_zh: explZh,
      grammar_rule:
        typeof errObj.grammar_rule === 'string' && errObj.grammar_rule.trim()
          ? errObj.grammar_rule.trim()
          : '請依句意與文法結構核對詞形、時態與搭配。',
      learning_tip:
        typeof errObj.learning_tip === 'string' ? errObj.learning_tip.trim() : '',
      examples,
      confidence:
        typeof errObj.confidence === 'number' && !Number.isNaN(errObj.confidence)
          ? Math.max(0, Math.min(1, errObj.confidence))
          : 0.95,
    });
  }

  if (issues.length > 0) {
    return { valid: false, errors: issues };
  }

  const lowConfidenceTokens = Array.isArray(obj.low_confidence_tokens)
    ? obj.low_confidence_tokens.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : [];

  return {
    valid: true,
    errors: [],
    data: {
      question_text: questionText || '（未提供中文題目）',
      original_answer: originalAnswer,
      ocr_confidence: ocrConfidence,
      low_confidence_tokens: lowConfidenceTokens,
      is_fully_correct:
        typeof obj.is_fully_correct === 'boolean'
          ? obj.is_fully_correct
          : validatedErrors.length === 0 &&
            originalAnswer.toLowerCase() === basicCorrection.toLowerCase(),
      grading: {
        estimated_score: estimatedScore,
        max_score: maxScore,
        reasoning: reasoning.length > 0 ? reasoning : ['已依據學測翻譯評分重點檢視語意完整性與文法精確度。'],
        deduction_reasons: deductionReasons,
        priority_improvements: priorityImprovements,
        gsat_reference_answer: gsatRef,
      },
      basic_correction: basicCorrection,
      advanced_correction: advancedCorrection,
      errors: validatedErrors,
      overall_feedback:
        typeof obj.overall_feedback === 'string' && obj.overall_feedback.trim()
          ? obj.overall_feedback.trim()
          : '請對照逐字標記與文法規則進行複習。',
    },
  };
}

export function extractJsonFromText(rawText: string = ''): {
  parsed?: unknown;
  error?: string;
} {
  const trimmed = (typeof rawText === 'string' ? rawText : String(rawText ?? '')).trim();
  if (!trimmed) {
    return { error: '貼上的內容為空，請貼上 Gemini 回傳的 JSON 或批改結果。' };
  }

  // Strip ```json ... ``` code fences if present
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  try {
    return { parsed: JSON.parse(candidate) };
  } catch {
    // Attempt finding first { ... } block
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        return { parsed: JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) };
      } catch (innerErr) {
        return {
          error: `JSON 格式無法解析：${innerErr instanceof Error ? innerErr.message : '語法錯誤'}`,
        };
      }
    }
    return { error: '找不到合法的 JSON 物件，請確認 Gemini 輸出是否完整包含大括號 { ... }。' };
  }
}

export function validateCoolEnglishPayload(raw: unknown): {
  valid: boolean;
  data?: CoolEnglishParsedPayload;
  errors: string[];
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, errors: ['Cool English 解析結果必須是物件。'] };
  }
  const obj = raw as Record<string, unknown>;
  const originalEssay = typeof obj.original_essay === 'string' ? obj.original_essay.trim() : '';
  const correctedEssay = typeof obj.corrected_essay === 'string' ? obj.corrected_essay.trim() : '';

  if (!originalEssay) {
    return { valid: false, errors: ['缺少作文原文 (original_essay)。'] };
  }

  const errorsArr = Array.isArray(obj.errors) ? obj.errors : [];
  const normalizedErrors = errorsArr
    .filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === 'object')
    .map((e, i) => ({
      error_id: typeof e.error_id === 'string' && e.error_id.trim() ? e.error_id.trim() : `essay_err_${i + 1}`,
      original_sentence:
        typeof e.original_sentence === 'string' && e.original_sentence.trim()
          ? e.original_sentence.trim()
          : originalEssay.split(/[.!?]\s+/)[0] || originalEssay,
      corrected_sentence:
        typeof e.corrected_sentence === 'string' && e.corrected_sentence.trim()
          ? e.corrected_sentence.trim()
          : correctedEssay.split(/[.!?]\s+/)[0] || originalEssay,
      original_segment: typeof e.original_segment === 'string' ? e.original_segment.trim() : '',
      corrected_segment: typeof e.corrected_segment === 'string' ? e.corrected_segment.trim() : '',
      error_category: normalizeErrorCategory(
        typeof e.error_category === 'string' ? e.error_category : 'Grammar Error'
      ),
      sub_category: typeof e.sub_category === 'string' ? e.sub_category.trim() : '',
      explanation_zh:
        typeof e.explanation_zh === 'string' && e.explanation_zh.trim()
          ? e.explanation_zh.trim()
          : '作文批改建議修正此處用法。',
      grammar_rule:
        typeof e.grammar_rule === 'string' && e.grammar_rule.trim()
          ? e.grammar_rule.trim()
          : '請注意作文語境中的詞彙搭配與句型一致性。',
      learning_tip: typeof e.learning_tip === 'string' ? e.learning_tip.trim() : '',
      examples: Array.isArray(e.examples)
        ? e.examples
            .filter(
              (ex): ex is { english: string; chinese: string } =>
                Boolean(ex) &&
                typeof ex === 'object' &&
                typeof (ex as Record<string, unknown>).english === 'string' &&
                typeof (ex as Record<string, unknown>).chinese === 'string'
            )
            .slice(0, 4)
        : [],
    }));

  const rubric = Array.isArray(obj.rubric_dimensions)
    ? obj.rubric_dimensions
        .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object')
        .map((r) => ({
          dimension: typeof r.dimension === 'string' ? r.dimension : '整體表現',
          score: typeof r.score === 'string' ? r.score : String(r.score ?? '-'),
          comment: typeof r.comment === 'string' ? r.comment : '',
        }))
    : [];

  return {
    valid: true,
    errors: [],
    data: {
      title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : 'Cool English 作文批改紀錄',
      original_essay: originalEssay,
      raw_feedback: typeof obj.raw_feedback === 'string' ? obj.raw_feedback.trim() : '',
      corrected_essay: correctedEssay || originalEssay,
      comments: typeof obj.comments === 'string' ? obj.comments.trim() : '',
      score_summary: typeof obj.score_summary === 'string' ? obj.score_summary.trim() : '',
      rubric_dimensions: rubric,
      errors: normalizedErrors,
    },
  };
}
