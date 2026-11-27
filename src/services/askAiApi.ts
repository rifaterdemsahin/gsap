export interface AskAiAnswer {
  name: string;
  answer: string;
}

export interface AskAiPayload {
  question: string;
  context?: string;
  answers?: AskAiAnswer[];
}

export interface AskAiResult {
  answer: string;
  infographicDataUrl: string;
  provider: string;
  textModel: string;
  imageModel: string;
  geminiConfigured: boolean;
  warnings: string[];
}

export async function askAi(
  payload: AskAiPayload,
  signal?: AbortSignal,
): Promise<AskAiResult> {
  const response = await fetch('/api/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

  if (!response.ok) {
    let message = `Request failed (HTTP ${response.status})`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // Keep the generic message.
    }
    throw new Error(message);
  }

  const body = (await response.json()) as AskAiResult & { ok: boolean };
  return {
    answer: body.answer,
    infographicDataUrl: body.infographicDataUrl,
    provider: body.provider,
    textModel: body.textModel,
    imageModel: body.imageModel,
    geminiConfigured: Boolean(body.geminiConfigured),
    warnings: Array.isArray(body.warnings) ? body.warnings : [],
  };
}
