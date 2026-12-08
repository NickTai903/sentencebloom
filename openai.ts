type Schema = {
  type: string;
  nullable?: boolean;
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
};

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };
type Content = string | { parts: Part[] };

export const Type = {
  OBJECT: 'object', ARRAY: 'array', STRING: 'string',
  NUMBER: 'number', INTEGER: 'integer', BOOLEAN: 'boolean',
} as const;

function strictSchema(schema: Schema, optional = false): Record<string, unknown> {
  const result: Record<string, unknown> = {
    type: optional || schema.nullable ? [schema.type.toLowerCase(), 'null'] : schema.type.toLowerCase(),
  };
  if (schema.properties) {
    result.additionalProperties = false;
    result.required = Object.keys(schema.properties);
    result.properties = Object.fromEntries(Object.entries(schema.properties).map(([key, value]) =>
      [key, strictSchema(value, !schema.required?.includes(key))]));
  }
  if (schema.items) result.items = strictSchema(schema.items);
  return result;
}

class AiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function mapAiError(error: unknown) {
  if (error instanceof AiError) return error;
  if (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name)) {
    return new AiError(504, 'AI_TIMEOUT', 'AI 處理逾時，請稍後重試。圖片較多時可分批上傳。');
  }
  return new AiError(502, 'AI_RESPONSE_ERROR', 'AI 連線或回傳資料異常，請稍後重試。');
}

export type OpenAiRequest = {
  model: string;
  contents: Content;
  config: { systemInstruction?: string; responseSchema: Schema; responseMimeType?: string };
};

async function requestOpenAi(apiKey: string, request: OpenAiRequest, stream: boolean) {
  const parts = typeof request.contents === 'string' ? [{ text: request.contents }] : request.contents.parts;
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    signal: AbortSignal.timeout(52_000),
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: request.model,
      store: false,
      stream,
      instructions: request.config.systemInstruction,
      input: [{ role: 'user', content: parts.map((part) => 'text' in part
        ? { type: 'input_text', text: part.text }
        : { type: 'input_image', image_url: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`, detail: 'high' }) }],
      text: { format: { type: 'json_schema', name: 'sentencebloom', strict: true, schema: strictSchema(request.config.responseSchema) } },
    }),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    if (response.status === 404 || payload?.error?.code === 'model_not_found') {
      throw new AiError(503, 'AI_MODEL_UNAVAILABLE', 'OpenAI 模型無法使用，請檢查伺服器的 OPENAI_MODEL 與 API 專案權限。');
    }
    if ([401, 403].includes(response.status)) {
      throw new AiError(503, 'AI_KEY_INVALID', 'OpenAI 驗證失敗，請檢查伺服器 API 金鑰與專案權限。');
    }
    if (payload?.error?.code === 'insufficient_quota') {
      throw new AiError(503, 'AI_QUOTA', 'OpenAI API 額度不足，請檢查 API 帳務。');
    }
    if (response.status === 429) {
      throw new AiError(429, 'AI_RATE_LIMIT', 'OpenAI 暫時達到使用速率上限，請稍後重試。');
    }
    throw new AiError(502, 'AI_UPSTREAM_ERROR', 'OpenAI 無法處理這次請求，請稍後重試。');
  }
  return response;
}

export async function generateAiContent(apiKey: string, request: OpenAiRequest) {
  const response = await requestOpenAi(apiKey, request, false);
  const payload = await response.json();
  const content: Array<{ type: string; text?: string }> = (payload.output ?? [])
    .filter((item: { type: string }) => item.type === 'message').flatMap((item: { content: unknown[] }) => item.content);
  if (content.some((part) => part.type === 'refusal')) {
    throw new AiError(422, 'AI_REFUSAL', '模型無法解析這份內容，請確認圖片或改用手動匯入。');
  }
  const text = content.filter((part) => part.type === 'output_text').map((part) => part.text).join('').trim();
  if (payload.status !== 'completed' || !text) {
    throw new AiError(502, 'AI_INCOMPLETE', 'AI 回覆不完整，請重試或分批上傳。');
  }
  return { text };
}


export async function streamAiContent(apiKey: string, request: OpenAiRequest) {
  const response = await requestOpenAi(apiKey, request, true);
  if (!response.body) throw new AiError(502, 'AI_EMPTY_STREAM', 'AI 串流沒有內容，請重試。');
  const reader = response.body.getReader();

  return (async function* () {
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const data = line.slice(6).trim();
          if (data === '[DONE]') continue;
          const event = JSON.parse(data) as { type: string; delta?: string };
          if (event.type === 'response.output_text.delta' && event.delta) yield { text: event.delta };
          if (event.type === 'response.completed') return;
          if (['error', 'response.failed', 'response.incomplete', 'response.refusal.done'].includes(event.type)) {
            throw new AiError(502, 'AI_INCOMPLETE', 'AI 沒有完成批改，請重試或減少圖片張數。');
          }
        }
      }
      throw new AiError(502, 'AI_STREAM_TRUNCATED', 'AI 串流中斷，請重試。');
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  })();
}
