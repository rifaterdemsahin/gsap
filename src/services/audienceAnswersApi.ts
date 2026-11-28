export interface AudienceAnswerRecord {
  id: string;
  deckId: string;
  deckTitle?: string;
  slideId: string;
  slideTitle?: string;
  questionId: string;
  question: string;
  name: string;
  answer: string;
  createdAtIso: string;
}

export interface SubmitAudienceAnswerPayload {
  deckId: string;
  deckTitle?: string;
  slideId: string;
  slideTitle?: string;
  questionId: string;
  question: string;
  name: string;
  answer: string;
}

export interface AudienceAnswersResult {
  configured: boolean;
  answers: AudienceAnswerRecord[];
}

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    return body.error || `Request failed (HTTP ${response.status})`;
  } catch {
    return `Request failed (HTTP ${response.status})`;
  }
}

export async function submitAudienceAnswer(
  payload: SubmitAudienceAnswerPayload,
): Promise<AudienceAnswerRecord> {
  const response = await fetch('/api/answers', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(await readError(response));
  }

  const body = (await response.json()) as {
    ok: boolean;
    answer: AudienceAnswerRecord;
  };
  return body.answer;
}

export async function fetchAudienceAnswers(
  deckId: string,
  slideId: string,
  signal?: AbortSignal,
): Promise<AudienceAnswersResult> {
  const params = new URLSearchParams({ deckId, slideId });
  const response = await fetch(`/api/answers?${params.toString()}`, {
    signal,
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(await readError(response));
  }

  const body = (await response.json()) as {
    ok: boolean;
    configured?: boolean;
    answers?: AudienceAnswerRecord[];
  };

  return {
    configured: body.configured !== false,
    answers: Array.isArray(body.answers) ? body.answers : [],
  };
}

export async function clearAudienceAnswers(
  deckId: string,
  slideId?: string,
): Promise<{ ok: boolean; deletedCount: number; message: string }> {
  const response = await fetch('/api/answers/clear', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deckId, slideId }),
  });

  if (!response.ok) {
    throw new Error(await readError(response));
  }

  return (await response.json()) as {
    ok: boolean;
    deletedCount: number;
    message: string;
  };
}
