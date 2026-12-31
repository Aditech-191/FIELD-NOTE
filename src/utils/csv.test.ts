import test from 'node:test';
import assert from 'node:assert/strict';
import type { ObservationRow, Study } from '../types';
import { escapeCsvCell, makeCsvFilename, serializeStudyRowsToCsv } from './csv';

const demoStudy: Study = {
  id: 'study_1',
  title: 'Water Point Survey',
  description: 'Daily borehole checks',
  createdAt: '2026-12-31T10:00:00.000Z',
  updatedAt: '2026-12-31T10:00:00.000Z',
  fields: [
    { id: 'f1', key: 'site', name: 'Site', type: 'text', required: true },
    { id: 'f2', key: 'temp', name: 'Temperature', type: 'number', unit: '°C', required: false },
    { id: 'f3', key: 'working', name: 'Working', type: 'boolean', required: true },
  ],
};

test('escapeCsvCell handles commas, quotes, negative numbers, and formula strings', () => {
  assert.equal(escapeCsvCell('Borehole, "North"'), '"Borehole, ""North"""');
  assert.equal(escapeCsvCell(-2.5), '-2.5');
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell(true), 'yes');
  assert.equal(escapeCsvCell(null), '');
});

test('serializeStudyRowsToCsv emits UTF-8 BOM, unit headers, and optional GPS columns', () => {
  const rows: ObservationRow[] = [
    {
      id: 'r1',
      studyId: 'study_1',
      values: { site: 'Well A', temp: 22.4, working: true },
      transcript: 'Well A, temperature 22.4, working',
      flags: [],
      source: 'audio',
      language: 'en',
      location: {
        latitude: 0.3475964,
        longitude: 32.5825197,
        capturedAt: '2026-12-31T12:00:00.000Z',
      },
      recordedAt: '2026-12-31T12:00:00.000Z',
      confirmedAt: '2026-12-31T12:01:00.000Z',
    },
  ];

  const csv = serializeStudyRowsToCsv(demoStudy, rows);
  assert.equal(csv.startsWith('\uFEFF'), true);
  const lines = csv.slice(1).split('\r\n');
  assert.equal(
    lines[0],
    'Row,Confirmed At,Source,Language,Site,Temperature (°C),Working,Latitude,Longitude,Flags,Transcript'
  );
  assert.equal(
    lines[1],
    '1,2026-12-31T12:01:00.000Z,audio,English,Well A,22.4,yes,0.347596,32.58252,,"Well A, temperature 22.4, working"'
  );
});

test('makeCsvFilename sanitizes study titles', () => {
  const name = makeCsvFilename('Community Water Points (2027)!');
  assert.match(name, /^community-water-points-2027-\d{4}-\d{2}-\d{2}\.csv$/);
});
