import test from 'node:test';
import assert from 'node:assert/strict';
import { computeWordDiff } from './diff';
import { scheduleMistakeReview, computeRetrievability } from './fsrs';
import {
  extractJsonFromText,
  validateStructuredCorrection,
  validateCoolEnglishPayload,
  computeContentHash,
} from './geminiValidation';
import {
  calculateDaysUntilExam,
  computeDashboardMetrics,
  analyzeCrossSourceWeaknesses,
} from './analytics';
import {
  FALLBACK_FREE_MODEL,
  generateContentStreamWithRetry,
  generateContentWithRetry,
  mapGeminiError,
} from './geminiRetry';
import { extractStreamingPreview } from '../lib/apiClient';
import { MistakeRecord } from '../types/domain';

function makeMistake(overrides: Partial<MistakeRecord> = {}): MistakeRecord {
  return {
    mistake_id: 'm_1',
    user_id: 'user_1',
    source_sentence_id: 's_1',
    source_type: 'exam_translation',
    group_id: 'grp_tense_error',
    original_text: 'I have went to school yesterday.',
    original_segment: 'have went',
    corrected_text: 'I went to school yesterday.',
    corrected_segment: 'went',
    advanced_text: 'I attended school yesterday.',
    chinese_meaning: '我昨天去上學了。',
    error_category: 'Tense Error',
    sub_category: 'Simple Past vs Present Perfect',
    error_explanation: 'yesterday 表示明確的過去時間，應使用過去式 went。',
    grammar_rule: '明確過去時間副詞搭配簡單過去式。',
    learning_tip: '看到 yesterday, ago, last night 時先檢查動詞時態。',
    example_sentences: [{ english: 'She visited Taipei yesterday.', chinese: '她昨天造訪台北。' }],
    confidence: 0.96,
    mastery_level: 20,
    review_status: 'learning',
    stability: 1.0,
    difficulty: 5.0,
    correct_dates: [],
    completed_typing: false,
    completed_application: false,
    completed_modes: [],
    mistake_count: 1,
    last_reviewed_at: '2026-12-01T00:00:00.000Z',
    next_review_at: '2026-12-02T00:00:00.000Z',
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

test('computeWordDiff isolates exact changed words instead of highlighting whole sentence', () => {
  const delDiff = computeWordDiff('I have went to school yesterday.', 'I went to school yesterday.');
  assert.equal(delDiff.hasChanges, true);
  assert.ok(delDiff.tokens.some((t) => t.kind === 'delete' && t.originalText === 'have'));
  assert.ok(delDiff.tokens.some((t) => t.kind === 'equal' && t.originalText.includes('went to school yesterday')));

  const repDiff = computeWordDiff('I have gone to school yesterday.', 'I went to school yesterday.');
  assert.ok(repDiff.tokens.some((t) => t.kind === 'replace' && t.originalText === 'have gone' && t.correctedText === 'went'));
});

test('computeWordDiff detects reordered words', () => {
  const diff = computeWordDiff('Always I study English.', 'I always study English.');
  assert.equal(diff.hasChanges, true);
  assert.ok(diff.summary.reorders >= 1 || diff.summary.replacements >= 1);
});

test('FSRS never marks a mistake mastered on a single right answer or multiple-choice only', () => {
  const m = makeMistake();
  const res1 = scheduleMistakeReview({
    mistake: m,
    isCorrect: true,
    quizMode: 'multiple_choice',
    responseTimeMs: 4000,
    nowIso: '2026-12-02T10:00:00.000Z',
  });
  assert.notEqual(res1.updatedMistake.review_status, 'mastered');
  assert.ok(res1.updatedMistake.mastery_level < 80);

  // Wrong answer lowers mastery and schedules rapid retry
  const resWrong = scheduleMistakeReview({
    mistake: res1.updatedMistake,
    isCorrect: false,
    quizMode: 'typing_correction',
    responseTimeMs: 15000,
    nowIso: '2026-12-03T10:00:00.000Z',
  });
  assert.ok(resWrong.updatedMistake.mastery_level < res1.updatedMistake.mastery_level);
  assert.equal(resWrong.updatedMistake.mistake_count, 2);
  assert.ok(resWrong.intervalDays <= 1);
});

test('FSRS grants mastered status only after multi-day + typing + new_application + multi-mode mastery', () => {
  const m = makeMistake({
    mastery_level: 74,
    correct_dates: ['2026-12-01'],
    completed_typing: true,
    completed_modes: ['typing_correction'],
    stability: 12,
  });
  const res = scheduleMistakeReview({
    mistake: m,
    isCorrect: true,
    quizMode: 'new_application',
    responseTimeMs: 9000,
    nowIso: '2026-12-03T10:00:00.000Z',
  });
  assert.equal(res.updatedMistake.review_status, 'mastered');
  assert.ok(res.intervalDays >= 21);
});

test('computeRetrievability decays monotonically with elapsed time', () => {
  const r1 = computeRetrievability(1, 5);
  const r5 = computeRetrievability(5, 5);
  assert.ok(r1 > r5);
  assert.ok(Math.abs(r5 - 0.9) < 0.01);
});

test('Gemini JSON import parser handles fenced markdown JSON and validates required fields', () => {
  const raw = '```json\n{"question_text":"我昨天去圖書館。","original_answer":"I go to library yesterday.","ocr_confidence":0.92,"grading":{"estimated_score":3,"max_score":4,"reasoning":["時態與冠詞"]},"basic_correction":"I went to the library yesterday.","advanced_correction":"I paid a visit to the library yesterday.","errors":[{"error_id":"e1","original_segment":"go","corrected_segment":"went","error_category":"Tense","explanation_zh":"昨天需用過去式","grammar_rule":"過去時間配過去式","learning_tip":"檢查時間副詞","examples":[{"english":"I went home.","chinese":"我回家了。"}],"confidence":0.95}],"overall_feedback":"注意時態與冠詞"}\n```';
  const extracted = extractJsonFromText(raw);
  assert.ok(extracted.parsed);
  const validated = validateStructuredCorrection(extracted.parsed);
  assert.equal(validated.valid, true);
  assert.equal(validated.data?.errors[0].error_category, 'Tense Error');
});

test('Cool English validator preserves original essay and normalizes errors', () => {
  const res = validateCoolEnglishPayload({
    title: 'AI in Education',
    original_essay: 'Many student think AI is helpful.',
    corrected_essay: 'Many students think AI is helpful.',
    score_summary: '16 / 20',
    errors: [
      {
        original_segment: 'student',
        corrected_segment: 'students',
        error_category: 'Singular/Plural Error',
        explanation_zh: 'many 後方應接複數可數名詞。',
      },
    ],
  });
  assert.equal(res.valid, true);
  assert.equal(res.data?.original_essay, 'Many student think AI is helpful.');
  assert.notEqual(computeContentHash('a b'), computeContentHash('a c'));
});

test('Analytics detects cross-source weaknesses across translation and Cool English essay', () => {
  const m1 = makeMistake({ mistake_id: 'm1', source_type: 'exam_translation', error_category: 'Article Error' });
  const m2 = makeMistake({ mistake_id: 'm2', source_type: 'cool_english_essay', error_category: 'Article Error' });
  const weaknesses = analyzeCrossSourceWeaknesses({ mistakes: [m1, m2], quizAttempts: [] });
  assert.equal(weaknesses[0].category, 'Article Error');
  assert.equal(weaknesses[0].isCrossSource, true);

  const metrics = computeDashboardMetrics({
    gsatExamDate: '2027-01-16',
    mistakes: [m1, m2],
    quizAttempts: [],
    studySessions: [],
    patternPractices: [],
    nowIso: '2026-12-03T12:00:00.000Z',
  });
  assert.equal(metrics.gsatDaysRemaining, calculateDaysUntilExam('2027-01-16', new Date('2026-12-03T12:00:00.000Z')));
  assert.equal(metrics.translationReviewCount, 1);
  assert.equal(metrics.essayWeaknessCount, 1);
});

test('generateContentWithRetry retries transient 503 errors and falls back to approved free-tier model', async () => {
  const modelsCalled: string[] = [];
  const fakeAi = {
    models: {
      generateContent: async (params: { model: string }) => {
        modelsCalled.push(params.model);
        if (params.model === 'gemini-4-hydrogen') {
          throw new Error(
            '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}'
          );
        }
        return { text: '{"ok":true}' };
      },
    },
  };

  const res = await generateContentWithRetry(
    fakeAi,
    { model: 'gemini-4-hydrogen', contents: 'hello' },
    { sleep: async () => {} }
  );
  assert.equal(res.text, '{"ok":true}');
  assert.deepEqual(modelsCalled, [
    'gemini-4-hydrogen',
    'gemini-4-hydrogen',
    'gemini-4-hydrogen',
    FALLBACK_FREE_MODEL,
  ]);
});

test('mapGeminiError converts raw 503 UNAVAILABLE JSON into clear Traditional Chinese 503 status', () => {
  const mapped = mapGeminiError(
    new Error(
      '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}'
    )
  );
  assert.equal(mapped.status, 503);
  assert.equal(mapped.code, 'MODEL_UNAVAILABLE');
  assert.ok(!mapped.message.includes('{"error"'));
});

test('computeWordDiff handles undefined or empty inputs safely without throwing', () => {
  const diffUndefined = computeWordDiff(
    undefined as unknown as string,
    undefined as unknown as string
  );
  assert.equal(diffUndefined.hasChanges, false);
  assert.equal(diffUndefined.tokens.length, 0);

  const diffPartial = computeWordDiff('Hello world.', undefined as unknown as string);
  assert.equal(diffPartial.hasChanges, true);
  assert.equal(diffPartial.summary.deletions, 1);
});

test('validateCoolEnglishPayload rejects empty AI response and fills defaults on partial valid payload', () => {
  const emptyRes = validateCoolEnglishPayload({});
  assert.equal(emptyRes.valid, false);
  assert.ok(emptyRes.errors.length > 0);

  const partialRes = validateCoolEnglishPayload({
    original_essay: 'I go to school yesterday.',
    errors: [
      {
        original_segment: 'go',
        corrected_segment: 'went',
        explanation_zh: 'yesterday 需搭配過去式動詞 went。',
      },
    ],
  });
  assert.equal(partialRes.valid, true);
  assert.equal(partialRes.data?.title, 'Cool English 作文批改紀錄');
  assert.equal(partialRes.data?.corrected_essay, 'I go to school yesterday.');
  assert.equal(partialRes.data?.errors.length, 1);
  assert.equal(partialRes.data?.errors[0].error_category, 'Grammar Error');
});

test('generateContentStreamWithRetry retries transient errors and streams chunks', async () => {
  const modelsCalled: string[] = [];
  const fakeAi = {
    models: {
      generateContent: async () => ({ text: '' }),
      generateContentStream: async (params: { model: string }) => {
        modelsCalled.push(params.model);
        if (params.model === 'gemini-4-hydrogen') {
          throw new Error('{"error":{"code":503,"status":"UNAVAILABLE"}}');
        }
        async function* gen() {
          yield { text: '{"question_text":"測試",' };
          yield { text: '"original_answer":"I go"}' };
        }
        return gen();
      },
    },
  };

  const stream = await generateContentStreamWithRetry(
    fakeAi,
    { model: 'gemini-4-hydrogen', contents: 'hello' },
    { sleep: async () => {} }
  );
  let acc = '';
  for await (const chunk of stream) {
    acc += chunk.text ?? '';
  }
  assert.equal(acc, '{"question_text":"測試","original_answer":"I go"}');
  assert.equal(modelsCalled[modelsCalled.length - 1], FALLBACK_FREE_MODEL);
});

test('extractStreamingPreview decodes partial JSON fields for live typewriter UI', () => {
  const partial = '{"question_text":"規律運動很重要。","original_answer":"Regular exercise keep';
  const preview = extractStreamingPreview(partial);
  assert.equal(preview.question_text, '規律運動很重要。');
  assert.equal(preview.original_answer, 'Regular exercise keep');
  assert.equal(preview.basic_correction, undefined);
});
