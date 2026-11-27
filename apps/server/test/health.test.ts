import assert from 'node:assert/strict';
import test from 'node:test';

import {
  FORBIDDEN_KEY_FIELDS,
  apiResponseSchema,
  healthDataSchema,
} from '@deepfish/contracts';

import { FakeEngine } from './fake-engine.js';
import { withServer } from './helpers.js';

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

test('GET /api/health matches the contract and never exposes the key', async () => {
  const previousKey = process.env.DEEPSEEK_API_KEY;
  const fakeKey = 'sk-test-not-a-real-key';
  process.env.DEEPSEEK_API_KEY = fakeKey;

  try {
    await withServer(new FakeEngine(), async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/health`);
      assert.equal(response.status, 200);

      const body: unknown = await response.json();
      const parsed = apiResponseSchema(healthDataSchema).safeParse(body);
      assert.equal(parsed.success, true);
      assert.deepEqual(findForbiddenFields(body), []);
      assert.equal(JSON.stringify(body).includes(fakeKey), false);

      if (parsed.success && parsed.data.ok) {
        assert.equal(parsed.data.data.engine.available, true);
        assert.equal(parsed.data.data.llm.configured, true);
      } else {
        assert.fail('健康检查返回了失败响应');
      }
    });
  } finally {
    if (previousKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = previousKey;
  }
});

test('GET /api/health reports a missing engine without failing', async () => {
  const engine = new FakeEngine();
  engine.available = false;

  await withServer(engine, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/health`);
    assert.equal(response.status, 200);

    const body: unknown = await response.json();
    const parsed = apiResponseSchema(healthDataSchema).safeParse(body);
    assert.equal(parsed.success, true);

    if (parsed.success && parsed.data.ok) {
      assert.equal(parsed.data.data.engine.available, false);
    } else {
      assert.fail('健康检查返回了失败响应');
    }
  });
});

test('unknown routes return a structured error without leaking fields', async () => {
  await withServer(new FakeEngine(), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/nope`);
    assert.equal(response.status, 404);

    const body: unknown = await response.json();
    assert.equal(typeof body, 'object');
    assert.equal(JSON.stringify(body).includes('sk-'), false);
    assert.deepEqual(findForbiddenFields(body), []);
  });
});
