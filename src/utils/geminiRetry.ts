export interface GenerateContentParams {
  model: string;
  contents: unknown;
  config?: Record<string, unknown>;
}

export interface GenerateContentClient {
  models: {
    generateContent: (params: GenerateContentParams) => Promise<{ text?: string }>;
    generateContentStream?: (
      params: GenerateContentParams
    ) => Promise<AsyncGenerator<{ text?: string }>>;
  };
}

export const FALLBACK_FREE_MODEL = 'gemini-3.1-flash-lite';

function canUseFallback(error: unknown, model: string, pinned?: boolean) {
  const message = error instanceof Error ? error.message : String(error);
  return model.startsWith('gemini-') && model !== FALLBACK_FREE_MODEL &&
    (/\b404\b|\bNOT_FOUND\b/.test(message) || (!pinned && isTransientGeminiError(error)));
}

export function isTransientGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('temporarily unavailable') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('fetch failed')
  );
}

export function mapGeminiError(err: unknown): { status: number; message: string; code: string } {
  const raw = err instanceof Error ? err.message : String(err);
  let readable = raw;
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; code?: number; status?: string } };
    if (parsed?.error?.message) {
      readable = parsed.error.message;
    }
  } catch {
    // Raw message is already plain text or mixed text
  }

  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Gemini API 配額暫時不足，請稍候再試或改用「Gemini 手動匯入」。',
      code: 'QUOTA_EXCEEDED',
    };
  }
  if (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.toLowerCase().includes('high demand') ||
    raw.toLowerCase().includes('overloaded')
  ) {
    return {
      status: 503,
      message:
        'Gemini AI 伺服器目前流量尖峰暫時滿載（503），系統已自動重試仍忙碌中。請稍候幾秒後點擊「重試」，或先改用「Gemini 手動匯入」。',
      code: 'MODEL_UNAVAILABLE',
    };
  }
  if (raw.includes('404') || raw.includes('NOT_FOUND')) {
    return {
      status: 502,
      message: '目前的 Gemini 模型設定暫時無法存取，請檢查伺服器 GEMINI_MODEL 環境變數。',
      code: 'MODEL_NOT_FOUND',
    };
  }
  if (raw.includes('403') || raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED')) {
    return {
      status: 502,
      message: '伺服器端 Gemini API 金鑰無效或未啟用，請檢查環境設定。',
      code: 'GEMINI_AUTH_ERROR',
    };
  }
  if (raw.includes('timeout') || raw.includes('ETIMEDOUT') || raw.includes('AbortError')) {
    return {
      status: 504,
      message: 'Gemini AI 回應逾時，請檢查照片清晰度與網路連線後重試。',
      code: 'TIMEOUT',
    };
  }
  return {
    status: 500,
    message: `AI 處理失敗：${readable}`,
    code: 'AI_FAILED',
  };
}

export async function generateContentWithRetry(
  ai: GenerateContentClient,
  params: GenerateContentParams,
  options?: {
    customModelPinned?: boolean;
    sleep?: (ms: number) => Promise<void>;
    maxAttempts?: number;
  }
): Promise<{ text?: string }> {
  const maxAttempts = options?.maxAttempts ?? 3;
  const sleepFn = options?.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));

  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err) {
      lastErr = err;
      if (!isTransientGeminiError(err) || attempt === maxAttempts) {
        break;
      }
      const backoffMs = 600 * Math.pow(2, attempt - 1);
      await sleepFn(backoffMs);
    }
  }

  // Fallback to approved free-tier Flash Lite model when default model experiences 503 high demand
  if (canUseFallback(lastErr, params.model, options?.customModelPinned)) {
    try {
      return await ai.models.generateContent({
        ...params,
        model: FALLBACK_FREE_MODEL,
      });
    } catch (fallbackErr) {
      lastErr = fallbackErr;
    }
  }

  throw lastErr;
}

export async function generateContentStreamWithRetry(
  ai: GenerateContentClient,
  params: GenerateContentParams,
  options?: {
    customModelPinned?: boolean;
    sleep?: (ms: number) => Promise<void>;
    maxAttempts?: number;
  }
): Promise<AsyncGenerator<{ text?: string }>> {
  if (typeof ai.models.generateContentStream !== 'function') {
    throw new Error('Gemini SDK 未提供 generateContentStream 方法。');
  }
  const maxAttempts = options?.maxAttempts ?? 3;
  const sleepFn = options?.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));

  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await ai.models.generateContentStream(params);
    } catch (err) {
      lastErr = err;
      if (!isTransientGeminiError(err) || attempt === maxAttempts) {
        break;
      }
      const backoffMs = 600 * Math.pow(2, attempt - 1);
      await sleepFn(backoffMs);
    }
  }

  if (canUseFallback(lastErr, params.model, options?.customModelPinned)) {
    try {
      return await ai.models.generateContentStream({
        ...params,
        model: FALLBACK_FREE_MODEL,
      });
    } catch (fallbackErr) {
      lastErr = fallbackErr;
    }
  }

  throw lastErr;
}
