import type { CellValue, ObservationRow, Study } from '../types';

function neutralizeFormulaPrefix(text: string): string {
  if (/^[=+\-@\t\r]/.test(text)) {
    return `'${text}`;
  }
  return text;
}

export function escapeCsvCell(value: CellValue | string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }

  let raw: string;
  if (typeof value === 'boolean') {
    raw = value ? 'yes' : 'no';
  } else if (typeof value === 'number') {
    raw = Number.isFinite(value) ? String(value) : '';
  } else {
    raw = neutralizeFormulaPrefix(String(value));
  }

  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function buildFieldColumnHeader(name: string, unit?: string): string {
  if (unit && unit.trim()) {
    return `${name} (${unit.trim()})`;
  }
  return name;
}

export function serializeStudyRowsToCsv(study: Study, rows: ObservationRow[]): string {
  const hasGps = rows.some((row) => row.location != null);

  const headers: string[] = [
    'Row',
    'Confirmed At',
    'Source',
    'Language',
    ...study.fields.map((field) => buildFieldColumnHeader(field.name, field.unit)),
    ...(hasGps ? ['Latitude', 'Longitude'] : []),
    'Flags',
    'Transcript',
  ];

  const lines: string[] = [headers.map(escapeCsvCell).join(',')];

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const flagSummary =
      row.flags.length === 0
        ? ''
        : row.flags.map((flag) => `${flag.fieldName}: ${flag.message}`).join('; ');

    const lineValues = [
      i + 1,
      row.confirmedAt,
      row.source,
      row.language === 'sw' ? 'Swahili' : 'English',
      ...study.fields.map((field) => row.values[field.key]),
      ...(hasGps
        ? [
            row.location ? Number(row.location.latitude.toFixed(6)) : '',
            row.location ? Number(row.location.longitude.toFixed(6)) : '',
          ]
        : []),
      flagSummary,
      row.transcript,
    ];

    lines.push(lineValues.map(escapeCsvCell).join(','));
  }

  // UTF-8 BOM ensures Excel and Google Sheets render units (°C, µS) and Swahili text correctly.
  return `\uFEFF${lines.join('\r\n')}`;
}

export function makeCsvFilename(studyTitle: string): string {
  const slug = studyTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const dateStamp = new Date().toISOString().slice(0, 10);
  return `${slug || 'fieldnote-dataset'}-${dateStamp}.csv`;
}
