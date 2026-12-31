import test from 'node:test';
import assert from 'node:assert/strict';
import type { FieldDefinition } from '../types';
import {
  normalizeRowValues,
  parseCellInputForField,
  summarizeFlagCounts,
  validateObservation,
} from './validation';

const waterFields: FieldDefinition[] = [
  { id: '1', key: 'site', name: 'Site', type: 'text', required: true },
  {
    id: '2',
    key: 'ph',
    name: 'pH',
    type: 'number',
    min: 6.5,
    max: 8.5,
    required: true,
  },
  {
    id: '3',
    key: 'colour',
    name: 'Water colour',
    type: 'select',
    choices: ['clear', 'slightly cloudy', 'muddy', 'rusty'],
    required: false,
  },
  {
    id: '4',
    key: 'functioning',
    name: 'Functioning',
    type: 'boolean',
    required: true,
  },
];

test('parseCellInputForField normalizes numbers, booleans, and choices', () => {
  assert.equal(parseCellInputForField('6.8', waterFields[1]), 6.8);
  assert.equal(parseCellInputForField('approx', waterFields[1]), 'approx');
  assert.equal(parseCellInputForField('ndio', waterFields[3]), true);
  assert.equal(parseCellInputForField('not working', waterFields[3]), false);
  assert.equal(parseCellInputForField('Slightly Cloudy', waterFields[2]), 'slightly cloudy');
  assert.equal(parseCellInputForField('', waterFields[0]), null);
});

test('validateObservation flags missing, out-of-range, invalid number, and unlisted choice', () => {
  const values = normalizeRowValues(
    {
      site: '',
      ph: '9.2',
      colour: 'greenish',
      functioning: null,
    },
    waterFields
  );
  const flags = validateObservation(values, waterFields);
  const kinds = flags.map((f) => `${f.fieldKey}:${f.kind}`);

  assert.deepEqual(kinds, [
    'site:missing',
    'ph:out_of_range',
    'colour:unlisted_choice',
    'functioning:missing',
  ]);
  assert.deepEqual(summarizeFlagCounts(flags), { total: 4, errors: 1, warnings: 3 });

  const invalidNumFlags = validateObservation(
    { site: 'BH-1', ph: 'seven-ish', colour: 'clear', functioning: true },
    waterFields
  );
  assert.equal(invalidNumFlags.length, 1);
  assert.equal(invalidNumFlags[0].kind, 'invalid_number');
});

test('validateObservation returns zero flags for valid observation', () => {
  const values = normalizeRowValues(
    {
      site: 'Borehole 3',
      ph: 7.1,
      colour: 'clear',
      functioning: true,
    },
    waterFields
  );
  assert.deepEqual(validateObservation(values, waterFields), []);
});
