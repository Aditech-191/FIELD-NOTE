import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import type { FieldDefinition, ObservationLanguage } from './src/types';
import { normalizeFields } from './src/utils/schema';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-helium';

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/aac',
  'audio/flac',
]);

const MAX_AUDIO_BASE64_BYTES = 18 * 1024 * 1024; // ~13.5 MB decoded audio
const RATE_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const RATE_MAX_REQUESTS = 35;

const rateBuckets = new Map<string, number[]>();

function getVisitorKey(req: Request): string {
  const visitorHeader = req.headers['x-fieldnote-visitor'];
  const visitorId =
    typeof visitorHeader === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(visitorHeader)
      ? visitorHeader
      : '';
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  return visitorId ? `${ip}:${visitorId}` : ip;
}

function apiRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const key = getVisitorKey(req);
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;

  const existing = rateBuckets.get(key) ?? [];
  const active = existing.filter((ts) => ts > cutoff);

  if (active.length >= RATE_MAX_REQUESTS) {
    const oldest = active[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + RATE_WINDOW_MS - now) / 1000));
    res.setHeader('Retry-After', String(retryAfterSeconds));
    res.status(429).json({
      error: `Request limit reached to protect shared API quota. Please try again in ${retryAfterSeconds} seconds.`,
      retryAfterSeconds,
      code: 'RATE_LIMITED',
    });
    return;
  }

  active.push(now);
  rateBuckets.set(key, active);

  // Light periodic cleanup so the in-memory map stays small.
  if (rateBuckets.size > 500) {
    for (const [bucketKey, timestamps] of rateBuckets.entries()) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) rateBuckets.delete(bucketKey);
      else rateBuckets.set(bucketKey, fresh);
    }
  }

  next();
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function sanitizeAudioMimeType(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const base = raw.split(';')[0].trim().toLowerCase();
  if (!ALLOWED_AUDIO_MIME_TYPES.has(base)) return null;
  return base;
}

function sanitizeLanguage(raw: unknown): ObservationLanguage {
  return raw === 'sw' ? 'sw' : 'en';
}

function formatGeminiError(err: unknown): {
  status: number;
  message: string;
  code: string;
  retryAfterSeconds?: number;
} {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const statusMatch =
    (err as { status?: number })?.status ??
    (rawMessage.includes('429') || rawMessage.includes('RESOURCE_EXHAUSTED')
      ? 429
      : rawMessage.includes('403') || rawMessage.includes('PERMISSION_DENIED')
        ? 403
        : rawMessage.includes('API_KEY_INVALID') || rawMessage.includes('400')
          ? 400
          : 502);

  if (statusMatch === 429) {
    return {
      status: 429,
      code: 'QUOTA_EXCEEDED',
      retryAfterSeconds: 30,
      message: 'The Gemini quota is temporarily busy. Your recording is saved locally—try again in 30 seconds.',
    };
  }
  if (statusMatch === 403 || rawMessage.includes('API_KEY_INVALID')) {
    return {
      status: 503,
      code: 'API_KEY_ERROR',
      message: 'The server Gemini API key is missing or invalid. Check Settings > Secrets.',
    };
  }
  return {
    status: statusMatch >= 400 && statusMatch < 600 ? statusMatch : 502,
    code: 'GEMINI_ERROR',
    message: 'Could not process with Gemini right now. Your input is still saved locally—please retry.',
  };
}

function extractJsonText(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '{}';
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }
  return trimmed;
}

function summarizeFieldsForPrompt(fields: FieldDefinition[]): string {
  return fields
    .map((f) => {
      const details: string[] = [`type=${f.type}`];
      if (f.unit) details.push(`unit="${f.unit}"`);
      if (f.min !== null && f.min !== undefined) details.push(`min=${f.min}`);
      if (f.max !== null && f.max !== undefined) details.push(`max=${f.max}`);
      if (f.choices && f.choices.length > 0) details.push(`choices=[${f.choices.join(', ')}]`);
      details.push(f.required ? 'required' : 'optional');
      return `- key="${f.key}" | label="${f.name}" | ${details.join(', ')}${f.description ? ` | note="${f.description}"` : ''}`;
    })
    .join('\n');
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '20mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  // F1: Draft a structured survey schema from a plain-language study description.
  app.post('/api/build-form', apiRateLimiter, async (req: Request, res: Response) => {
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim() : '';

    if (description.length < 8) {
      res.status(400).json({
        error: 'Please describe your study in at least one short sentence.',
        code: 'INVALID_INPUT',
      });
      return;
    }
    if (description.length > 1200) {
      res.status(400).json({
        error: 'Study description is too long. Keep it under 1,200 characters.',
        code: 'INVALID_INPUT',
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server yet. Check Settings > Secrets.',
        code: 'API_KEY_ERROR',
      });
      return;
    }

    try {
      const startedAt = Date.now();
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        store: false,
        system_instruction:
          'You design clean, practical field research data-collection forms for students and researchers using phones outdoors. Draft 5 to 10 concise, measurable fields matching the user description. Always include a site/plot/point identifier field first. Prefer realistic scientific min/max ranges for numeric fields where standard ranges exist (e.g. water pH 6.5 to 8.5). Keep field names short, clear, and avoid collecting personal names or sensitive personal identifiers.',
        input: `Create a structured field survey form for this study:\n\n${description}`,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: {
                type: 'string',
                description: 'Concise 2-6 word title for the study',
              },
              fields: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string', description: 'Short human-readable column name' },
                    type: {
                      type: 'string',
                      enum: ['text', 'number', 'select', 'boolean'],
                    },
                    unit: {
                      type: 'string',
                      description: 'Measurement unit if numeric, e.g. pH, NTU, L/min, cm, °C. Empty string if none.',
                    },
                    hasMin: { type: 'boolean' },
                    min: { type: 'number' },
                    hasMax: { type: 'boolean' },
                    max: { type: 'number' },
                    choices: {
                      type: 'array',
                      items: { type: 'string' },
                      description: 'Allowed option strings for select fields; empty array otherwise.',
                    },
                    required: { type: 'boolean' },
                    description: {
                      type: 'string',
                      description: 'Brief 4-10 word hint for the data collector.',
                    },
                  },
                  required: ['name', 'type', 'required'],
                },
              },
            },
            required: ['title', 'fields'],
          },
        },
      });

      const parsed = JSON.parse(extractJsonText(interaction.output_text)) as {
        title?: string;
        fields?: Array<{
          name?: string;
          type?: string;
          unit?: string;
          hasMin?: boolean;
          min?: number;
          hasMax?: boolean;
          max?: number;
          choices?: string[];
          required?: boolean;
          description?: string;
        }>;
      };

      const mappedRaw = (parsed.fields ?? []).map((field) => ({
        name: field.name,
        type: field.type,
        unit: field.unit?.trim() || undefined,
        min: field.type === 'number' && field.hasMin ? field.min : null,
        max: field.type === 'number' && field.hasMax ? field.max : null,
        choices: field.type === 'select' ? field.choices ?? [] : [],
        required: Boolean(field.required),
        description: field.description?.trim() || undefined,
      }));

      const fields = normalizeFields(mappedRaw);
      if (fields.length === 0) {
        res.status(502).json({
          error: 'Could not generate form fields from that description. Try listing a few measurements.',
          code: 'EMPTY_SCHEMA',
        });
        return;
      }

      res.json({
        title: (parsed.title ?? 'Field Survey').trim().slice(0, 80),
        fields,
        processingMs: Date.now() - startedAt,
      });
    } catch (err) {
      const info = formatGeminiError(err);
      if (info.retryAfterSeconds) {
        res.setHeader('Retry-After', String(info.retryAfterSeconds));
      }
      res.status(info.status).json({
        error: info.message,
        code: info.code,
        retryAfterSeconds: info.retryAfterSeconds,
      });
    }
  });

  // F4: Extract transcript and structured values from spoken audio or typed note.
  app.post('/api/extract-observation', apiRateLimiter, async (req: Request, res: Response) => {
    const mode = req.body?.mode === 'audio' ? 'audio' : 'text';
    const language = sanitizeLanguage(req.body?.language);
    const fields = normalizeFields(req.body?.fields).slice(0, 25);

    if (fields.length === 0) {
      res.status(400).json({
        error: 'Add at least one field to your study form before processing observations.',
        code: 'INVALID_INPUT',
      });
      return;
    }

    let audioBase64 = '';
    let mimeType: string | null = null;
    let textNote = '';

    if (mode === 'audio') {
      mimeType = sanitizeAudioMimeType(req.body?.mimeType);
      audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';

      if (!mimeType || !audioBase64) {
        res.status(400).json({
          error: 'Audio recording is missing or uses an unsupported format.',
          code: 'INVALID_AUDIO',
        });
        return;
      }
      if (audioBase64.length > MAX_AUDIO_BASE64_BYTES) {
        res.status(413).json({
          error: 'Audio clip is too large. Please keep recordings under 60 seconds.',
          code: 'AUDIO_TOO_LARGE',
        });
        return;
      }
    } else {
      textNote = typeof req.body?.textNote === 'string' ? req.body.textNote.trim() : '';
      if (textNote.length < 3 || textNote.length > 3000) {
        res.status(400).json({
          error: 'Please enter a short field note (3 to 3,000 characters).',
          code: 'INVALID_INPUT',
        });
        return;
      }
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server yet. Check Settings > Secrets.',
        code: 'API_KEY_ERROR',
      });
      return;
    }

    const validKeys = fields.map((f) => f.key);
    const fieldListText = summarizeFieldsForPrompt(fields);
    const languageGuidance =
      language === 'sw'
        ? 'The speaker may speak Swahili (possibly mixed with English terms like pH or NTU). Transcribe accurately in the spoken language, translate select choices to match the listed English choice strings when clearly synonymous (e.g. "safi" -> "clear", "ndio" -> "yes", "hapana" -> "no"), and convert spoken Swahili numbers (e.g. "saba nukta mbili") into standard decimal digits ("7.2").'
        : 'Transcribe accurately in English and convert spoken numbers (e.g. "six point eight") into standard decimal digits ("6.8").';

    const promptText = [
      'Extract one structured observation row from the provided field note.',
      'Strict rules:',
      '1. NEVER guess, infer, or invent any value that was not explicitly stated.',
      '2. Only include entries in "entries" for fields that were clearly spoken or written. Omit unsaid fields completely.',
      '3. For numeric fields, return ONLY the plain number string (e.g. "6.8"), without units. Do NOT clamp or fix out-of-range numbers—return the exact number heard so our validator can flag it.',
      '4. For select fields, return the closest matching choice text ONLY if it matches what was said; if the speaker said a value not in the allowed list (e.g. "greenish"), return the literal word heard so our validator flags it.',
      '5. For boolean fields, return "yes" or "no".',
      languageGuidance,
      '',
      'Study fields:',
      fieldListText,
      ...(mode === 'text' ? ['', `Field note text:\n${textNote}`] : []),
    ].join('\n');

    try {
      const startedAt = Date.now();
      const input =
        mode === 'audio'
          ? [
              {
                type: 'audio' as const,
                mime_type: mimeType as string,
                data: audioBase64,
              },
              {
                type: 'text' as const,
                text: promptText,
              },
            ]
          : promptText;

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        store: false,
        system_instruction:
          'You transcribe and parse spoken field research observations into exact structured entries. Never guess missing measurements and never silently alter out-of-range values.',
        input,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              transcript: {
                type: 'string',
                description: 'Accurate verbatim transcript of what was heard or read.',
              },
              entries: {
                type: 'array',
                description: 'Only fields explicitly mentioned in the observation. Omit unsaid fields.',
                items: {
                  type: 'object',
                  properties: {
                    key: {
                      type: 'string',
                      enum: validKeys,
                    },
                    value: {
                      type: 'string',
                      description: 'Exact value extracted as a plain string.',
                    },
                  },
                  required: ['key', 'value'],
                },
              },
            },
            required: ['transcript', 'entries'],
          },
        },
      });

      const parsed = JSON.parse(extractJsonText(interaction.output_text)) as {
        transcript?: string;
        entries?: Array<{ key?: string; value?: string }>;
      };

      const values: Record<string, string | null> = {};
      for (const field of fields) {
        values[field.key] = null;
      }

      const validKeySet = new Set(validKeys);
      for (const entry of parsed.entries ?? []) {
        if (entry.key && validKeySet.has(entry.key) && typeof entry.value === 'string') {
          const cleaned = entry.value.trim();
          if (cleaned) {
            values[entry.key] = cleaned;
          }
        }
      }

      res.json({
        transcript: (parsed.transcript ?? textNote).trim(),
        values,
        processingMs: Date.now() - startedAt,
      });
    } catch (err) {
      const info = formatGeminiError(err);
      if (info.retryAfterSeconds) {
        res.setHeader('Retry-After', String(info.retryAfterSeconds));
      }
      res.status(info.status).json({
        error: info.message,
        code: info.code,
        retryAfterSeconds: info.retryAfterSeconds,
      });
    }
  });

  // Bonus: Voice correction using Gemini function calling (e.g. "change pH to 7.1").
  app.post('/api/voice-correct', apiRateLimiter, async (req: Request, res: Response) => {
    const mode = req.body?.mode === 'audio' ? 'audio' : 'text';
    const language = sanitizeLanguage(req.body?.language);
    const fields = normalizeFields(req.body?.fields).slice(0, 25);
    const currentValues =
      req.body?.currentValues && typeof req.body.currentValues === 'object'
        ? (req.body.currentValues as Record<string, unknown>)
        : {};

    if (fields.length === 0) {
      res.status(400).json({ error: 'No study fields supplied.', code: 'INVALID_INPUT' });
      return;
    }

    let audioBase64 = '';
    let mimeType: string | null = null;
    let commandText = '';

    if (mode === 'audio') {
      mimeType = sanitizeAudioMimeType(req.body?.mimeType);
      audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
      if (!mimeType || !audioBase64 || audioBase64.length > MAX_AUDIO_BASE64_BYTES) {
        res.status(400).json({
          error: 'Correction audio is missing, invalid, or too large.',
          code: 'INVALID_AUDIO',
        });
        return;
      }
    } else {
      commandText = typeof req.body?.commandText === 'string' ? req.body.commandText.trim() : '';
      if (commandText.length < 2 || commandText.length > 500) {
        res.status(400).json({
          error: 'Enter a short correction such as "change pH to 7.1".',
          code: 'INVALID_INPUT',
        });
        return;
      }
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server yet. Check Settings > Secrets.',
        code: 'API_KEY_ERROR',
      });
      return;
    }

    const validKeys = fields.map((f) => f.key);
    const tools = [
      {
        type: 'function' as const,
        name: 'update_field',
        description:
          'Update one field value in the current observation row based on the spoken or typed correction. Use clear_value=true if the user asked to clear/blank the field.',
        parameters: {
          type: 'object',
          properties: {
            field_key: {
              type: 'string',
              enum: validKeys,
              description: 'Exact field key to update.',
            },
            new_value: {
              type: 'string',
              description:
                'New value as a plain string (e.g. "7.1", "clear", "yes", "no"). Leave empty when clear_value is true.',
            },
            clear_value: {
              type: 'boolean',
              description: 'True only if the user explicitly asked to blank/clear/remove the field value.',
            },
            heard_text: {
              type: 'string',
              description: 'Short transcript of the correction command.',
            },
          },
          required: ['field_key', 'new_value'],
        },
      },
    ];

    const summaryPrompt = [
      'Apply the requested correction to the current field observation by calling update_field for each field mentioned.',
      language === 'sw' ? 'The command may be in Swahili or English.' : 'The command is in English.',
      'Only call update_field for fields explicitly requested to change.',
      '',
      'Fields:',
      summarizeFieldsForPrompt(fields),
      '',
      'Current row values:',
      JSON.stringify(currentValues),
      ...(mode === 'text' ? ['', `Correction command: ${commandText}`] : []),
    ].join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        store: false,
        system_instruction:
          'You apply concise field-data row corrections using the update_field function tool. Do not change fields that were not mentioned.',
        input:
          mode === 'audio'
            ? [
                {
                  type: 'audio' as const,
                  mime_type: mimeType as string,
                  data: audioBase64,
                },
                { type: 'text' as const, text: summaryPrompt },
              ]
            : summaryPrompt,
        tools,
        generation_config: { thinking_level: 'low' },
      });

      const validKeySet = new Set(validKeys);
      const updates: Array<{ fieldKey: string; value: string | null }> = [];
      let heardText = commandText;

      for (const step of interaction.steps ?? []) {
        if (step.type === 'function_call' && step.name === 'update_field') {
          const args = (step.arguments ?? {}) as {
            field_key?: string;
            new_value?: string;
            clear_value?: boolean;
            heard_text?: string;
          };
          if (args.heard_text && typeof args.heard_text === 'string') {
            heardText = args.heard_text.trim();
          }
          if (args.field_key && validKeySet.has(args.field_key)) {
            updates.push({
              fieldKey: args.field_key,
              value: args.clear_value ? null : String(args.new_value ?? '').trim() || null,
            });
          }
        }
      }

      if (updates.length === 0) {
        res.status(422).json({
          error: 'Could not tell which field to update. Try saying e.g. "change pH to 7.1".',
          code: 'NO_UPDATE_MATCHED',
        });
        return;
      }

      res.json({ updates, heardText });
    } catch (err) {
      const info = formatGeminiError(err);
      if (info.retryAfterSeconds) {
        res.setHeader('Retry-After', String(info.retryAfterSeconds));
      }
      res.status(info.status).json({
        error: info.message,
        code: info.code,
        retryAfterSeconds: info.retryAfterSeconds,
      });
    }
  });

  // Return clean 404 JSON for unknown API routes.
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  // Mount Vite middleware in development, static dist in production.
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (indexFile.startsWith(distDir + path.sep) && fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FieldNote server running on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start FieldNote server:', err);
  process.exit(1);
});
