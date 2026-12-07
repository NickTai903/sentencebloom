import { auth } from './firebase';
import {
  CoolEnglishParsedPayload,
  PatternEvaluationResult,
  StructuredCorrectionPayload,
} from '../types/domain';

export interface ServerHealthStatus {
  ok: boolean;
  aiConfigured: boolean;
  provider: 'openai' | 'gemini' | null;
  model: string;
  firebaseConfigured: boolean;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const user = auth.currentUser;
  if (user) {
    const token = await user.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const headers = await getAuthHeaders();
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const rawText = await res.text();
  let parsed: unknown = null;
  if (rawText.trim()) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }
  const data =
    parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;

  if (!data && res.status === 404) throw new Error('Vercel 尚未部署 SentenceBloom AI API（404）。');
  if (!data && res.status === 413) throw new Error('圖片總容量過大，請減少圖片張數或先裁切。');
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string'
        ? data.error
        : `伺服器錯誤 (${res.status})，請稍後重試。`
    );
  }
  if (!data || Object.keys(data).length === 0) {
    throw new Error(
      'AI 服務未回傳有效解析內容（可能伺服器連線異常或回傳空白），請重試或改用「Gemini 手動匯入」。'
    );
  }
  return data as T;
}

export async function fetchServerHealth(): Promise<ServerHealthStatus> {
  const res = await fetch('/api/health');
  if (!res.ok) {
    throw new Error('無法取得伺服器狀態');
  }
  return (await res.json()) as ServerHealthStatus;
}

export interface OcrTranslateResponse {
  unreadable: boolean;
  unreadable_reason_zh?: string;
  question_text: string;
  original_answer: string;
  teacher_reference?: string;
  ocr_confidence: number;
  low_confidence_tokens: string[];
}

export function requestOcrTranslate(
  images: Array<{ mimeType: string; base64Data: string; role: string }>
): Promise<OcrTranslateResponse> {
  return postJson<OcrTranslateResponse>('/api/ai/ocr-translate', { images });
}

export function requestGradeTranslation(params: {
  question_text: string;
  original_answer: string;
  teacher_reference?: string;
  ocr_confidence: number;
}): Promise<StructuredCorrectionPayload & { score_disclaimer: string }> {
  return postJson('/api/ai/grade-translation', params);
}

export interface StreamingCorrectionResult extends StructuredCorrectionPayload {
  score_disclaimer: string;
  teacher_reference?: string;
  unreadable?: boolean;
  unreadable_reason_zh?: string;
}

export interface StreamingPreviewFields {
  question_text?: string;
  original_answer?: string;
  basic_correction?: string;
  advanced_correction?: string;
  overall_feedback?: string;
  estimated_score?: string;
}

/**
 * Extracts partial string fields from an incomplete streaming JSON string
 * so the UI can display live typewriter text as tokens arrive.
 */
export function extractStreamingPreview(accumulated: string): StreamingPreviewFields {
  const preview: StreamingPreviewFields = {};
  const extractStr = (key: string): string | undefined => {
    const pattern = new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)`);
    const match = accumulated.match(pattern);
    if (!match) return undefined;
    try {
      // Close the string safely to decode escaped chars like \n, \"
      return JSON.parse(`"${match[1]}"`) as string;
    } catch {
      return match[1].replace(/\\n/g, '\n').replace(/\\"/g, '"');
    }
  };

  preview.question_text = extractStr('question_text');
  preview.original_answer = extractStr('original_answer');
  preview.basic_correction = extractStr('basic_correction');
  preview.advanced_correction = extractStr('advanced_correction');
  preview.overall_feedback = extractStr('overall_feedback');

  const scoreMatch = accumulated.match(/"estimated_score"\s*:\s*([0-9.]+)/);
  if (scoreMatch) preview.estimated_score = scoreMatch[1];

  return preview;
}

async function postSseStream(
  url: string,
  body: unknown,
  callbacks?: {
    onStage?: (stage: string) => void;
    onChunk?: (delta: string, accumulated: string) => void;
  }
): Promise<StreamingCorrectionResult> {
  const headers = await getAuthHeaders();
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const rawText = await res.text();
    let msg = res.status === 404 ? 'Vercel 尚未部署 SentenceBloom AI API（404）。' : res.status === 413 ? '圖片總容量過大，請減少張數或先裁切。' : `伺服器錯誤 (${res.status})，請稍後重試。`;
    try {
      const parsed = JSON.parse(rawText) as { error?: string };
      if (typeof parsed?.error === 'string') msg = parsed.error;
    } catch {
      // ignore non-json error body
    }
    throw new Error(msg);
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error('瀏覽器不支援串流讀取回應，請更新瀏覽器或重試。');
  }

  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let finalResult: StreamingCorrectionResult | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr) continue;
      let evt: Record<string, unknown>;
      try {
        evt = JSON.parse(jsonStr) as Record<string, unknown>;
      } catch {
        continue;
      }
      if (evt.type === 'stage' && typeof evt.stage === 'string') {
        callbacks?.onStage?.(evt.stage);
      } else if (
        evt.type === 'chunk' &&
        typeof evt.delta === 'string' &&
        typeof evt.accumulated === 'string'
      ) {
        callbacks?.onChunk?.(evt.delta, evt.accumulated);
      } else if (evt.type === 'error') {
        throw new Error(typeof evt.error === 'string' ? evt.error : 'AI 串流處理失敗，請重試。');
      } else if (evt.type === 'done' && evt.result && typeof evt.result === 'object') {
        finalResult = evt.result as StreamingCorrectionResult;
      }
    }
  }

  if (!finalResult) {
    throw new Error('AI 串流未回傳完整結果，請稍後重試。');
  }
  return finalResult;
}

export function requestOcrAndGradeStream(
  params: {
    images: Array<{ mimeType: string; base64Data: string; role: string }>;
    question_text?: string;
    teacher_reference?: string;
  },
  callbacks?: {
    onStage?: (stage: string) => void;
    onChunk?: (delta: string, accumulated: string) => void;
  }
): Promise<StreamingCorrectionResult> {
  return postSseStream('/api/ai/ocr-and-grade-stream', params, callbacks);
}

export function requestGradeTranslationStream(
  params: {
    question_text: string;
    original_answer: string;
    teacher_reference?: string;
    ocr_confidence: number;
  },
  callbacks?: {
    onStage?: (stage: string) => void;
    onChunk?: (delta: string, accumulated: string) => void;
  }
): Promise<StreamingCorrectionResult> {
  return postSseStream('/api/ai/grade-translation-stream', params, callbacks);
}

export function requestParseCoolEnglish(params: {
  title?: string;
  original_essay?: string;
  raw_feedback?: string;
  corrected_essay?: string;
  images?: Array<{ mimeType: string; base64Data: string; role: string }>;
}): Promise<CoolEnglishParsedPayload> {
  return postJson('/api/ai/parse-cool-english', params);
}

export function requestGeneratedQuizItem(params: {
  mistake: Record<string, unknown>;
  quiz_mode: 'new_application' | 'multiple_choice';
}): Promise<{
  prompt_zh: string;
  prompt_en_stem: string;
  options: string[];
  correct_answer: string;
  explanation_zh: string;
}> {
  return postJson('/api/ai/generate-quiz-item', params);
}

export function requestEvaluatePattern(params: {
  pattern_name: string;
  pattern_formula: string;
  prompt_text: string;
  user_sentence: string;
}): Promise<PatternEvaluationResult> {
  return postJson('/api/ai/evaluate-pattern', params);
}

export function requestWeaknessReport(summary: unknown): Promise<{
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
}> {
  return postJson('/api/ai/weakness-report', { summary });
}

export function requestEvaluateQuizAnswer(input: {
  mode: 'translation' | 'new_application';
  prompt: string;
  answer: string;
  reference: string;
  rule: string;
}) {
  return postJson<{ accepted: boolean; corrected: string; explanation: string }>('/api/ai/evaluate-quiz-answer', input);
}
