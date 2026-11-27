import assert from 'node:assert/strict';
import test from 'node:test';

import {
  FORBIDDEN_KEY_FIELDS,
  analyzeRequestSchema,
  analyzeResultSchema,
  apiResponseSchema,
  evaluateDataSchema,
  explainRequestSchema,
  healthDataSchema,
} from '../src/index.js';

import analyzeInvalidFen from '../src/fixtures/analyze.invalid-fen.json' with { type: 'json' };
import analyzeStartpos from '../src/fixtures/analyze.startpos.json' with { type: 'json' };
import evaluateMixed from '../src/fixtures/evaluate.mixed.json' with { type: 'json' };
import explainValid from '../src/fixtures/explain.valid.json' with { type: 'json' };
import healthInvalidKey from '../src/fixtures/health.invalid-key.json' with { type: 'json' };
import healthValid from '../src/fixtures/health.json' with { type: 'json' };

function findForbiddenFields(value: unknown, path = '$'): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => findForbiddenFields(item, `${path}[${index}]`));
  }
  if (!value || typeof value !== 'object') return [];

  const hits: string[] = [];
  for (const [field, child] of Object.entries(value)) {
    if (FORBIDDEN_KEY_FIELDS.some((forbidden) => forbidden === field)) {
      hits.push(`${path}.${field}`);
    }
    hits.push(...findForbiddenFields(child, `${path}.${field}`));
  }
  return hits;
}

test('health fixture matches the contract', () => {
  const parsed = apiResponseSchema(healthDataSchema).safeParse(healthValid);
  assert.equal(parsed.success, true);
  assert.deepEqual(findForbiddenFields(healthValid), []);
});

test('health contract rejects key-derived fields', () => {
  const parsed = apiResponseSchema(healthDataSchema).safeParse(healthInvalidKey);
  assert.equal(parsed.success, false);
});

test('analyze result fixture matches the contract', () => {
  const parsed = analyzeResultSchema.safeParse(analyzeStartpos);
  assert.equal(parsed.success, true);
});

test('analyze request requires a six-field FEN', () => {
  const parsed = analyzeRequestSchema.safeParse(analyzeInvalidFen);
  assert.equal(parsed.success, false);
  if (!parsed.success) {
    assert.match(parsed.error.issues[0]?.message ?? '', /6 个字段/);
  }
});

test('evaluate results share the same score/best shape', () => {
  const parsed = evaluateDataSchema.safeParse(evaluateMixed);
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.depth, 10);
    assert.equal(parsed.data.results[0]?.ok, true);
    assert.equal(parsed.data.results[1]?.ok, false);
  }
});

test('explain request accepts verified before/after positions', () => {
  const parsed = explainRequestSchema.safeParse(explainValid);
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.san, 'e4');
    assert.equal(parsed.data.swing?.beforeCp, 28);
  }
});
