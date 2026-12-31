import test from 'node:test';
import assert from 'node:assert/strict';
import {
  describeFieldConstraints,
  ensureUniqueKey,
  normalizeFields,
  slugifyFieldKey,
} from './schema';

test('slugifyFieldKey produces safe snake_case identifiers', () => {
  assert.equal(slugifyFieldKey('Flow Rate (L/min)'), 'flow_rate_l_min');
  assert.equal(slugifyFieldKey('2nd Reading'), 'f_2nd_reading');
  assert.equal(slugifyFieldKey('   '), 'field');
});

test('ensureUniqueKey deduplicates colliding keys deterministically', () => {
  const used = new Set(['ph', 'ph_2']);
  assert.equal(ensureUniqueKey('pH', used), 'ph_3');
});

test('normalizeFields swaps inverted min/max and keeps unique keys', () => {
  const fields = normalizeFields([
    { name: 'pH', type: 'number', min: 8.5, max: 6.5, required: true },
    { name: 'pH', type: 'number', unit: 'recheck', min: '6', max: '9' },
    { name: 'Colour', type: 'select', choices: 'clear, Clear, muddy; rusty' },
    { name: '   ', type: 'text' },
  ]);

  assert.equal(fields.length, 3);
  assert.equal(fields[0].min, 6.5);
  assert.equal(fields[0].max, 8.5);
  assert.equal(fields[0].key, 'ph');
  assert.equal(fields[1].key, 'ph_2');
  assert.deepEqual(fields[2].choices, ['clear', 'muddy', 'rusty']);
});

test('describeFieldConstraints formats readable inline metadata', () => {
  const [ph] = normalizeFields([
    { name: 'pH', type: 'number', unit: 'pH', min: 6.5, max: 8.5, required: true },
  ]);
  assert.equal(describeFieldConstraints(ph), '6.5–8.5 · Required');
});
