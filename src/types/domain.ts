export type SourceType =
  | 'exam_translation'
  | 'cool_english_essay'
  | 'manual_entry'
  | 'gemini_import'
  | 'pattern_practice';

export const ERROR_CATEGORIES = [
  'Grammar Error',
  'Vocabulary Error',
  'Spelling Error',
  'Tense Error',
  'Subject-Verb Agreement',
  'Article Error',
  'Preposition Error',
  'Word Form Error',
  'Singular/Plural Error',
  'Sentence Structure',
  'Relative Clause',
  'Chinese-English Translation Issue',
  'Unnatural Expression',
  'Semantic Issue',
] as const;

export type ErrorCategory = (typeof ERROR_CATEGORIES)[number];

export const ERROR_CATEGORY_LABELS_ZH: Record<string, string> = {
  'Grammar Error': '文法錯誤',
  'Vocabulary Error': '單字誤用',
  'Spelling Error': '拼字錯誤',
  'Tense Error': '時態錯誤',
  'Subject-Verb Agreement': '主詞動詞一致',
  'Article Error': '冠詞錯誤',
  'Preposition Error': '介系詞錯誤',
  'Word Form Error': '詞性誤用',
  'Singular/Plural Error': '單複數錯誤',
  'Sentence Structure': '句型結構',
  'Relative Clause': '關係子句',
  'Chinese-English Translation Issue': '中翻英直譯問題',
  'Unnatural Expression': '表達不自然',
  'Semantic Issue': '語意偏差',
  Tense: '時態錯誤',
};

export const SOURCE_TYPE_LABELS_ZH: Record<SourceType, string> = {
  exam_translation: '學測翻譯',
  cool_english_essay: 'Cool English 作文',
  manual_entry: '手動輸入',
  gemini_import: 'Gemini 匯入',
  pattern_practice: '新句型應用',
};

export type QuizMode =
  | 'translation'
  | 'typing_correction'
  | 'error_detection'
  | 'new_application'
  | 'multiple_choice';

export type PatternPracticeMode =
  | 'lesson'
  | 'zh_to_en'
  | 'situational'
  | 'rewrite'
  | 'advanced_apply'
  | 'mixed_quiz';

export type ReviewStatus = 'new' | 'learning' | 'reviewing' | 'mastered';

export type NavPageId =
  | 'dashboard'
  | 'ai-correction'
  | 'mistake-notebook'
  | 'review-center'
  | 'quiz-center'
  | 'sentence-patterns'
  | 'analytics'
  | 'review-calendar'
  | 'settings';

export interface ExampleSentence {
  english: string;
  chinese: string;
}

export interface UserSettings {
  user_id: string;
  gsat_exam_date: string;
  daily_goal: number;
  notifications_enabled: boolean;
  reminder_time: string;
  reminder_frequency: 'daily' | 'every_2_days' | 'weekdays' | 'off';
  theme_mode: 'light' | 'dark' | 'system';
  reduced_motion: boolean;
  fcm_token: string;
  created_at?: unknown;
  updated_at?: unknown;
}

export interface SentenceRecord {
  sentence_id: string;
  user_id: string;
  source_type: Exclude<SourceType, 'pattern_practice'>;
  question_text: string;
  original_answer: string;
  teacher_reference: string;
  image_storage_path: string;
  ocr_confidence: number;
  low_confidence_tokens: string[];
  content_hash: string;
  created_at: string;
  updated_at: string;
}

export interface RubricDimension {
  dimension: string;
  score: string;
  comment: string;
}

export interface EssayRecord {
  essay_id: string;
  user_id: string;
  source_type: 'cool_english_essay' | 'manual_entry' | 'gemini_import';
  title: string;
  original_essay: string;
  raw_feedback: string;
  corrected_essay: string;
  comments: string;
  score_summary: string;
  rubric_dimensions: RubricDimension[];
  error_categories: string[];
  suggestions: string[];
  imported_at: string;
  content_hash: string;
  created_at: string;
  updated_at: string;
}

export interface CorrectionRecord {
  correction_id: string;
  user_id: string;
  source_sentence_id: string;
  source_type: Exclude<SourceType, 'pattern_practice'>;
  estimated_score: number | null;
  max_score: number | null;
  score_disclaimer: string;
  reasoning: string[];
  deduction_reasons: string[];
  priority_improvements: string[];
  gsat_reference_answer: string;
  basic_correction: string;
  advanced_correction: string;
  overall_feedback: string;
  is_fully_correct: boolean;
  created_at: string;
  updated_at: string;
}

export interface MistakeRecord {
  mistake_id: string;
  user_id: string;
  source_sentence_id: string;
  source_type: SourceType;
  group_id: string;
  original_text: string;
  original_segment: string;
  corrected_text: string;
  corrected_segment: string;
  advanced_text: string;
  chinese_meaning: string;
  error_category: string;
  sub_category: string;
  error_explanation: string;
  grammar_rule: string;
  learning_tip: string;
  example_sentences: ExampleSentence[];
  confidence: number;
  mastery_level: number;
  review_status: ReviewStatus;
  stability: number;
  difficulty: number;
  correct_dates: string[];
  completed_typing: boolean;
  completed_application: boolean;
  completed_modes: string[];
  mistake_count: number;
  last_reviewed_at: string;
  next_review_at: string;
  created_at: string;
  updated_at: string;
}

export interface MistakeGroup {
  group_id: string;
  user_id: string;
  error_category: string;
  title_zh: string;
  mistake_ids: string[];
  source_types: SourceType[];
  total_occurrences: number;
  created_at: string;
  updated_at: string;
}

export interface QuizAttempt {
  attempt_id: string;
  user_id: string;
  mistake_id: string;
  quiz_mode: QuizMode;
  prompt_text: string;
  user_answer: string;
  correct_answer: string;
  is_correct: boolean;
  response_time_ms: number;
  explanation_zh: string;
  mastery_before: number;
  mastery_after: number;
  attempted_at: string;
  created_at: string;
}

export interface ReviewSchedule {
  schedule_id: string;
  user_id: string;
  mistake_id: string;
  next_review_at: string;
  interval_days: number;
  stability: number;
  difficulty: number;
  retrievability: number;
  status: 'due' | 'upcoming' | 'overdue' | 'mastered_check';
  created_at: string;
  updated_at: string;
}

export interface StudySession {
  session_id: string;
  user_id: string;
  date_key: string;
  duration_seconds: number;
  reviewed_count: number;
  quizzes_completed: number;
  patterns_practiced: number;
  created_at: string;
  updated_at: string;
}

export interface NotificationItem {
  notification_id: string;
  user_id: string;
  type: 'daily_reminder' | 'due_review' | 'overdue_review' | 'weekly_report';
  title: string;
  body: string;
  is_read: boolean;
  scheduled_for: string;
  created_at: string;
  updated_at: string;
}

export interface PatternPractice {
  practice_id: string;
  user_id: string;
  pattern_name: string;
  pattern_formula: string;
  practice_mode: PatternPracticeMode;
  prompt_text: string;
  user_sentence: string;
  is_passed: boolean;
  feedback_zh: string;
  corrected_sentence: string;
  linked_error_category: string;
  practiced_at: string;
  created_at: string;
}

export interface StructuredErrorItem {
  error_id: string;
  original_segment: string;
  corrected_segment: string;
  error_category: string;
  sub_category?: string;
  explanation_zh: string;
  grammar_rule: string;
  learning_tip: string;
  examples: ExampleSentence[];
  confidence: number;
}

export interface StructuredCorrectionPayload {
  question_text: string;
  original_answer: string;
  ocr_confidence: number;
  low_confidence_tokens?: string[];
  is_fully_correct?: boolean;
  grading: {
    estimated_score: number | null;
    max_score: number | null;
    reasoning: string[];
    deduction_reasons?: string[];
    priority_improvements?: string[];
    gsat_reference_answer?: string;
  };
  basic_correction: string;
  advanced_correction: string;
  errors: StructuredErrorItem[];
  overall_feedback: string;
}

export interface CoolEnglishParsedPayload {
  title: string;
  original_essay: string;
  raw_feedback: string;
  corrected_essay: string;
  comments: string;
  score_summary: string;
  rubric_dimensions: RubricDimension[];
  errors: Array<{
    error_id: string;
    original_sentence: string;
    corrected_sentence: string;
    original_segment: string;
    corrected_segment: string;
    error_category: string;
    sub_category?: string;
    explanation_zh: string;
    grammar_rule: string;
    learning_tip: string;
    examples: ExampleSentence[];
  }>;
}

export interface SentencePatternTemplate {
  pattern_id: string;
  pattern_name: string;
  formula: string;
  explanation_zh: string;
  usage_scenarios: string[];
  basic_example: ExampleSentence;
  advanced_example: ExampleSentence;
  common_mistakes: string[];
  similar_patterns: Array<{ pattern: string; difference_zh: string }>;
  target_error_categories: string[];
  exercises: Array<{
    mode: PatternPracticeMode;
    prompt_zh: string;
    context_hint: string;
    reference_answer: string;
  }>;
}

export interface PatternEvaluationResult {
  is_passed: boolean;
  checks: {
    grammar: { ok: boolean; note: string };
    semantics: { ok: boolean; note: string };
    structure: { ok: boolean; note: string };
    collocation: { ok: boolean; note: string };
    naturalness: { ok: boolean; note: string };
    task_fulfillment: { ok: boolean; note: string };
  };
  corrected_sentence: string;
  feedback_zh: string;
  extracted_error?: {
    original_segment: string;
    corrected_segment: string;
    error_category: string;
    explanation_zh: string;
    grammar_rule: string;
  };
}
