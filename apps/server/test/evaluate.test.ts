import assert from 'node:assert/strict';
import test from 'node:test';

import { apiResponseSchema, evaluateDataSchema } from '@deepfish/contracts';

import { FakeEngine } from './fake-engine.js';
import { errorCodeOf, postJson, withServer } from './helpers.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const ILLEGAL = '8/8/8/8/8/8/8/8 w - - 0 1';
const MATE = '7k/6Q1/5K2/8/8/8/8/8 b - - 0 1';

test('POST /api/evaluate returns per-position results in the shared shape', async () => {
  const engine = new FakeEngine();

  await withServer(engine, async (baseUrl) => {
    const { status, body } = await postJson(baseUrl, '/api/evaluate', {
      fens: [START, AFTER_E4],
      depth: 10,
      timeoutMs: 2500,
    });
    assert.equal(status, 200);

    const parsed = apiResponseSchema(evaluateDataSchema).safeParse(body);
    assert.equal(parsed.success, true);
    if (!parsed.success || !parsed.data.ok) {
      assert.fail('evaluate 返回了失败响应');
    }

    const data = parsed.data.data;
    assert.equal(data.depth, 10);
    assert.equal(data.results.length, 2);
    assert.equal(data.results[0]?.ok, true);
    assert.equal(data.results[1]?.ok, true);

    const first = data.results[0];
    if (first?.ok) {
      assert.equal(first.best?.san, 'e4');
      assert.equal(first.score?.value, 28);
    }
  });

  assert.equal(engine.calls.length, 2);
  assert.equal(engine.calls[0]?.options.timeoutMs, 2500);
});

test('POST /api/evaluate resolves terminal positions locally', async () => {
  const engine = new FakeEngine();

  await withServer(engine, async (baseUrl) => {
    const { status, body } = await postJson(baseUrl, '/api/evaluate', {
      fens: [START, MATE],
      depth: 10,
    });
    assert.equal(status, 200);

    const parsed = apiResponseSchema(evaluateDataSchema).safeParse(body);
    assert.equal(parsed.success, true);
    if (!parsed.success || !parsed.data.ok) {
      assert.fail('evaluate 返回了失败响应');
    }

    const terminal = parsed.data.data.results[1];
    assert.ok(terminal);
    assert.equal(terminal.ok, true);
    if (terminal.ok) {
      assert.equal(terminal.score?.type, 'mate');
      assert.equal(terminal.best, null);
    }
  });

  assert.equal(engine.calls.length, 1);
});

test('POST /api/evaluate reports bad FENs per item without failing the batch', async () => {
  const engine = new FakeEngine();

  await withServer(engine, async (baseUrl) => {
    const { status, body } = await postJson(baseUrl, '/api/evaluate', {
      fens: [START, ILLEGAL],
      depth: 10,
    });
    assert.equal(status, 200);

    const parsed = apiResponseSchema(evaluateDataSchema).safeParse(body);
    assert.equal(parsed.success, true);
    if (!parsed.success || !parsed.data.ok) {
      assert.fail('evaluate 返回了失败响应');
    }

    const bad = parsed.data.data.results[1];
    assert.ok(bad);
    assert.equal(bad.ok, false);
    if (!bad.ok) assert.equal(bad.error.code, 'BAD_FEN');
  });

  assert.equal(engine.calls.length, 1);
});

test('POST /api/evaluate validates batch size and engine availability', async () => {
  const engine = new FakeEngine();

  await withServer(engine, async (baseUrl) => {
    const empty = await postJson(baseUrl, '/api/evaluate', { fens: [] });
    assert.equal(empty.status, 400);
    assert.equal(errorCodeOf(empty.body), 'BAD_REQUEST');

    const tooMany = await postJson(baseUrl, '/api/evaluate', {
      fens: Array.from({ length: 41 }, () => START),
    });
    assert.equal(tooMany.status, 400);
    assert.equal(errorCodeOf(tooMany.body), 'BAD_REQUEST');
  });

  engine.available = false;
  await withServer(engine, async (baseUrl) => {
    const { status, body } = await postJson(baseUrl, '/api/evaluate', {
      fens: [START],
    });
    assert.equal(status, 503);
    assert.equal(errorCodeOf(body), 'ENGINE_MISSING');
  });
});
