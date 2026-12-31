import type { CellValue, FieldDefinition, ObservationLanguage } from '../types';

const VISITOR_ID_KEY = 'fieldnote_visitor_id';

function getVisitorId(): string {
  try {
    let existing = window.localStorage.getItem(VISITOR_ID_KEY);
    if (!existing) {
      existing = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      window.localStorage.setItem(VISITOR_ID_KEY, existing);
    }
    return existing;
  } catch {
    return 'visitor_anon';
  }
}

export class ApiRequestError extends Error {
  status: number;
  code: string;
  retryAfterSeconds?: number;

  constructor(message: string, status: number, code = 'API_ERROR', retryAfterSeconds?: number) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

async function postJson<T>(url: string, body: Record<string, unknown>): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-FieldNote-Visitor': getVisitorId(),
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiRequestError(
      'You appear to be offline or the server could not be reached. Your recording is safely saved on this device.',
      0,
      'OFFLINE'
    );
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    // Response wasn't JSON.
  }

  if (!response.ok) {
    const retryHeader = response.headers.get('Retry-After');
    const retryAfterSeconds =
      typeof data.retryAfterSeconds === 'number'
        ? data.retryAfterSeconds
        : retryHeader
          ? Number(retryHeader) || undefined
          : undefined;
    throw new ApiRequestError(
      typeof data.error === 'string' ? data.error : `Request failed (${response.status}).`,
      response.status,
      typeof data.code === 'string' ? data.code : 'API_ERROR',
      retryAfterSeconds
    );
  }

  return data as T;
}

export async function buildFormFromDescription(description: string): Promise<{
  title: string;
  fields: FieldDefinition[];
  processingMs: number;
}> {
  return postJson('/api/build-form', { description });
}

export async function extractObservationFromInput(payload: {
  mode: 'audio' | 'text';
  language: ObservationLanguage;
  fields: FieldDefinition[];
  audioBase64?: string;
  mimeType?: string;
  textNote?: string;
}): Promise<{
  transcript: string;
  values: Record<string, string | null>;
  processingMs: number;
}> {
  return postJson('/api/extract-observation', payload);
}

export async function voiceCorrectObservation(payload: {
  mode: 'audio' | 'text';
  language: ObservationLanguage;
  fields: FieldDefinition[];
  currentValues: Record<string, CellValue>;
  audioBase64?: string;
  mimeType?: string;
  commandText?: string;
}): Promise<{
  updates: Array<{ fieldKey: string; value: string | null }>;
  heardText: string;
}> {
  return postJson('/api/voice-correct', payload);
}
