import type { FieldDefinition, FieldType } from '../types';

const VALID_FIELD_TYPES: ReadonlySet<string> = new Set([
  'text',
  'number',
  'select',
  'boolean',
]);

export function slugifyFieldKey(name: string, fallback = 'field'): string {
  const cleaned = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);

  if (!cleaned) {
    return fallback;
  }
  return /^[0-9]/.test(cleaned) ? `f_${cleaned}` : cleaned;
}

export function ensureUniqueKey(
  candidate: string,
  usedKeys: ReadonlySet<string>
): string {
  const base = slugifyFieldKey(candidate);
  if (!usedKeys.has(base)) {
    return base;
  }
  let counter = 2;
  while (usedKeys.has(`${base}_${counter}`)) {
    counter += 1;
  }
  return `${base}_${counter}`;
}

export function createFieldId(prefix = 'fld'): string {
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${random}`;
}

export function normalizeFieldType(value: unknown): FieldType {
  if (typeof value === 'string' && VALID_FIELD_TYPES.has(value.toLowerCase())) {
    return value.toLowerCase() as FieldType;
  }
  return 'text';
}

export function parseNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) {
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function normalizeChoices(value: unknown): string[] {
  if (Array.isArray(value)) {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of value) {
      const trimmed = String(item ?? '').trim();
      if (!trimmed) continue;
      const lower = trimmed.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      result.push(trimmed);
    }
    return result;
  }
  if (typeof value === 'string') {
    return normalizeChoices(value.split(/[,;\n]+/));
  }
  return [];
}

export interface RawFieldInput {
  id?: unknown;
  key?: unknown;
  name?: unknown;
  type?: unknown;
  unit?: unknown;
  min?: unknown;
  max?: unknown;
  choices?: unknown;
  required?: unknown;
  description?: unknown;
}

export function normalizeFields(rawFields: unknown): FieldDefinition[] {
  if (!Array.isArray(rawFields)) {
    return [];
  }

  const usedKeys = new Set<string>();
  const fields: FieldDefinition[] = [];

  for (let i = 0; i < rawFields.length; i += 1) {
    const raw = (rawFields[i] ?? {}) as RawFieldInput;
    const name = String(raw.name ?? '').trim();
    if (!name) continue;

    const rawKey = typeof raw.key === 'string' && raw.key.trim() ? raw.key : name;
    const key = ensureUniqueKey(rawKey, usedKeys);
    usedKeys.add(key);

    const type = normalizeFieldType(raw.type);
    const unit =
      typeof raw.unit === 'string' && raw.unit.trim() ? raw.unit.trim().slice(0, 32) : undefined;
    const description =
      typeof raw.description === 'string' && raw.description.trim()
        ? raw.description.trim().slice(0, 160)
        : undefined;

    let min = type === 'number' ? parseNullableNumber(raw.min) : null;
    let max = type === 'number' ? parseNullableNumber(raw.max) : null;
    if (min !== null && max !== null && min > max) {
      const swap = min;
      min = max;
      max = swap;
    }

    const choices = type === 'select' ? normalizeChoices(raw.choices) : [];
    const id =
      typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : createFieldId(`fld${i}`);

    fields.push({
      id,
      key,
      name: name.slice(0, 80),
      type,
      ...(unit ? { unit } : {}),
      ...(type === 'number' ? { min, max } : {}),
      ...(type === 'select' ? { choices } : {}),
      required: Boolean(raw.required),
      ...(description ? { description } : {}),
    });
  }

  return fields;
}

export function describeFieldConstraints(field: FieldDefinition): string {
  const parts: string[] = [];

  if (field.type === 'number') {
    if (field.unit && field.unit.toLowerCase() !== field.name.trim().toLowerCase()) {
      parts.push(field.unit);
    }
    if (field.min !== null && field.min !== undefined && field.max !== null && field.max !== undefined) {
      parts.push(`${field.min}–${field.max}`);
    } else if (field.min !== null && field.min !== undefined) {
      parts.push(`min ${field.min}`);
    } else if (field.max !== null && field.max !== undefined) {
      parts.push(`max ${field.max}`);
    }
  } else if (field.type === 'select') {
    if (field.choices && field.choices.length > 0) {
      parts.push(field.choices.join(', '));
    } else {
      parts.push('Choice');
    }
  } else if (field.type === 'boolean') {
    parts.push('Yes / No');
  } else if (field.unit) {
    parts.push(field.unit);
  } else {
    parts.push('Text');
  }

  if (field.required) {
    parts.push('Required');
  }

  return parts.join(' · ');
}
