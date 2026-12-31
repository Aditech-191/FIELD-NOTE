export type FieldType = 'text' | 'number' | 'select' | 'boolean';

export type ObservationLanguage = 'en' | 'sw';

export type AppView = 'overview' | 'form' | 'record' | 'dataset';

export interface FieldDefinition {
  id: string;
  key: string;
  name: string;
  type: FieldType;
  unit?: string;
  min?: number | null;
  max?: number | null;
  choices?: string[];
  required: boolean;
  description?: string;
}

export interface Study {
  id: string;
  title: string;
  description: string;
  fields: FieldDefinition[];
  isDemo?: boolean;
  approvedAt?: string | null;
  updatedAt: string;
  createdAt: string;
}

export type CellValue = string | number | boolean | null;

export type FlagKind = 'missing' | 'out_of_range' | 'invalid_number' | 'unlisted_choice';

export interface CellFlag {
  fieldKey: string;
  fieldName: string;
  kind: FlagKind;
  message: string;
  severity: 'error' | 'warning';
}

export interface GpsLocation {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  capturedAt: string;
}

export interface ObservationRow {
  id: string;
  studyId: string;
  values: Record<string, CellValue>;
  transcript: string;
  flags: CellFlag[];
  source: 'audio' | 'text' | 'sample' | 'manual';
  language: ObservationLanguage;
  location?: GpsLocation | null;
  recordedAt: string;
  confirmedAt: string;
  updatedAt?: string;
}

export interface PendingObservation {
  id: string;
  studyId: string;
  mode: 'audio' | 'text';
  audioBase64?: string;
  mimeType?: string;
  durationSeconds?: number;
  textNote?: string;
  language: ObservationLanguage;
  location?: GpsLocation | null;
  createdAt: string;
  status: 'pending' | 'processing' | 'error';
  lastError?: string;
  retryAfterSeconds?: number;
}

export interface DraftObservation {
  id: string;
  pendingId?: string;
  studyId: string;
  transcript: string;
  rawEntries: Record<string, CellValue>;
  values: Record<string, CellValue>;
  flags: CellFlag[];
  source: 'audio' | 'text' | 'sample';
  language: ObservationLanguage;
  audioBase64?: string;
  mimeType?: string;
  location?: GpsLocation | null;
  recordedAt: string;
  processingMs?: number;
}

export interface DemoSampleNote {
  id: string;
  label: string;
  context: string;
  language: ObservationLanguage;
  spokenText: string;
  highlights: string;
}
