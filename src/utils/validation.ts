import type { CellFlag, CellValue, FieldDefinition } from '../types';

export function isBlankValue(value: CellValue | undefined): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim() === '';
  return false;
}

export function parseCellInputForField(
  raw: unknown,
  field: FieldDefinition
): CellValue {
  if (raw === null || raw === undefined) {
    return null;
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed === '' || trimmed.toLowerCase() === 'null' || trimmed.toLowerCase() === 'n/a') {
      return null;
    }

    if (field.type === 'number') {
      const cleaned = trimmed.replace(/,/g, '').replace(/^\+/, '');
      const num = Number(cleaned);
      if (Number.isFinite(num)) {
        return num;
      }
      // Preserve non-numeric text so the deterministic validator flags it explicitly.
      return trimmed;
    }

    if (field.type === 'boolean') {
      const lower = trimmed.toLowerCase();
      if (
        ['yes', 'y', 'true', 'working', 'functioning', 'operational', 'ok', 'ndio', 'ndiyo'].includes(
          lower
        )
      ) {
        return true;
      }
      if (
        ['no', 'n', 'false', 'broken', 'not working', 'down', 'failed', 'hapana'].includes(lower)
      ) {
        return false;
      }
      return trimmed;
    }

    if (field.type === 'select' && field.choices && field.choices.length > 0) {
      const exact = field.choices.find(
        (choice) => choice.toLowerCase() === trimmed.toLowerCase()
      );
      if (exact) {
        return exact;
      }
      return trimmed;
    }

    return trimmed;
  }

  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    if (field.type === 'text') return String(raw);
    if (field.type === 'boolean') return raw !== 0;
    return raw;
  }

  if (typeof raw === 'boolean') {
    if (field.type === 'boolean') return raw;
    return raw ? 'yes' : 'no';
  }

  return String(raw).trim() || null;
}

export function normalizeRowValues(
  rawValues: Record<string, unknown>,
  fields: FieldDefinition[]
): Record<string, CellValue> {
  const result: Record<string, CellValue> = {};
  for (const field of fields) {
    if (Object.prototype.hasOwnProperty.call(rawValues, field.key)) {
      result[field.key] = parseCellInputForField(rawValues[field.key], field);
    } else {
      result[field.key] = null;
    }
  }
  return result;
}

export function validateObservation(
  values: Record<string, CellValue>,
  fields: FieldDefinition[]
): CellFlag[] {
  const flags: CellFlag[] = [];

  for (const field of fields) {
    const value = values[field.key];

    if (isBlankValue(value)) {
      if (field.required) {
        flags.push({
          fieldKey: field.key,
          fieldName: field.name,
          kind: 'missing',
          severity: 'warning',
          message: 'Required value missing',
        });
      }
      continue;
    }

    if (field.type === 'number') {
      const num =
        typeof value === 'number'
          ? value
          : typeof value === 'string' && value.trim() !== ''
            ? Number(value.trim().replace(/,/g, ''))
            : NaN;

      if (!Number.isFinite(num)) {
        flags.push({
          fieldKey: field.key,
          fieldName: field.name,
          kind: 'invalid_number',
          severity: 'error',
          message: `Expected a number${field.unit ? ` (${field.unit})` : ''}`,
        });
        continue;
      }

      const hasMin = field.min !== null && field.min !== undefined;
      const hasMax = field.max !== null && field.max !== undefined;
      const unitSuffix = field.unit ? ` ${field.unit}` : '';

      if (hasMin && num < (field.min as number)) {
        flags.push({
          fieldKey: field.key,
          fieldName: field.name,
          kind: 'out_of_range',
          severity: 'error',
          message: hasMax
            ? `Below allowed range (${field.min}–${field.max}${unitSuffix})`
            : `Below minimum (${field.min}${unitSuffix})`,
        });
      } else if (hasMax && num > (field.max as number)) {
        flags.push({
          fieldKey: field.key,
          fieldName: field.name,
          kind: 'out_of_range',
          severity: 'error',
          message: hasMin
            ? `Above allowed range (${field.min}–${field.max}${unitSuffix})`
            : `Above maximum (${field.max}${unitSuffix})`,
        });
      }
    } else if (field.type === 'select' && field.choices && field.choices.length > 0) {
      const str = String(value).trim().toLowerCase();
      const matched = field.choices.some((choice) => choice.toLowerCase() === str);
      if (!matched) {
        flags.push({
          fieldKey: field.key,
          fieldName: field.name,
          kind: 'unlisted_choice',
          severity: 'warning',
          message: `Not in allowed list: ${field.choices.join(', ')}`,
        });
      }
    } else if (field.type === 'boolean' && typeof value !== 'boolean') {
      flags.push({
        fieldKey: field.key,
        fieldName: field.name,
        kind: 'unlisted_choice',
        severity: 'warning',
        message: 'Choose Yes or No',
      });
    }
  }

  return flags;
}

export function formatCellDisplay(value: CellValue | undefined, field: FieldDefinition): string {
  if (isBlankValue(value)) return '—';
  if (field.type === 'boolean') {
    if (value === true) return 'Yes';
    if (value === false) return 'No';
  }
  return String(value);
}

export function summarizeFlagCounts(flags: CellFlag[]): {
  total: number;
  errors: number;
  warnings: number;
} {
  let errors = 0;
  let warnings = 0;
  for (const flag of flags) {
    if (flag.severity === 'error') errors += 1;
    else warnings += 1;
  }
  return { total: flags.length, errors, warnings };
}
