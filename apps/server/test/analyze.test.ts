import assert from 'node:assert/strict';
import test from 'node:test';

import { analyzeResultSchema, apiResponseSchema } from '@deepfish/contracts';

import { EngineError } from '../src/engine/types.js';
import { FakeEngine } from './fake-engine.js';
import { errorCodeOf, postJson, withServer } from './helpers.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const ILLEGAL = '8/8/8/8/8/8/8/8 w - - 0 1';
const MATE = '7k/6Q1/5K2/8/8/8/8/8 b - - 0 1';

test('POST /api/analyze returns the shared AnalyzeResult shape', async () => {
  const engine = new FakeEngine();

  await withServer(engine, async (baseUrl) => {
    const { status, body } = await postJson(baseUrl, '/api/analyze', {
      fen: START,
      depth: 16,
      multipv: 2,
    });
    assert.equal(status, 200);

    const parsed = apiResponseSchema(analyzeResultSchema).safeParse(body);
    assert.equal(parsed.success, true);
    if (!parsed.success || !parsed.data.ok) {
      assert.fail('analyze 返回了失败响应');
    }

    assert.equal(parsed.data.data.best?.san, 'e4');
    assert.equal(parsed.data.data.score?.value, 28);
    assert.equal(parsed.data.data.alternatives.length, 1);
    assert.equal(parsed.data.data.alternatives[0]?.move.san, 'd4');
    assert.equal(parsed.data.data.stats.depth, 16);
  });

  assert.equal(engine.calls.length, 1);
  assert.deepEqual(engine.calls[0]?.options, {
    depth: 16,
    multipv: 2,
    timeoutMs: 6000,
  });
});

test('POST /api/analyze rejects invalid parameters and FENs', async () => {
  const engine = new FakeEngine();

  await withServer(engine, async (baseUrl) => {
    const badDepth = await postJson(baseUrl, '/api/analyze', {
      fen: START,
      depth: 2,
    });
    assert.equal(badDepth.status, 400);
    assert.equal(errorCodeOf(badDepth.body), 'BAD_REQUEST');

    const shortFen = await postJson(baseUrl, '/api/analyze', {
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq',
    });
    assert.equal(shortFen.status, 400);
    assert.equal(errorCodeOf(shortFen.body), 'BAD_REQUEST');

    const illegalFen = await postJson(baseUrl, '/api/analyze', { fen: ILLEGAL });
    assert.equal(illegalFen.status, 400);
    assert.equal(errorCodeOf(illegalFen.body), 'BAD_FEN');
  });

  assert.equal(engine.calls.length, 0);
});

test('POST /api/analyze degrades clearly when the engine is missing', async () => {
  const engine = new FakeEngine();
  engine.available = false;

  await withServer(engine, async (baseUrl) => {
    const { status, body } = await postJson(baseUrl, '/api/analyze', { fen: START });
    assert.equal(status, 503);
    assert.equal(errorCodeOf(body), 'ENGINE_MISSING');
  });

  assert.equal(engine.calls.length, 0);
});

test('POST /api/analyze resolves terminal positions without the engine', async () => {
  const engine = new FakeEngine();
  engine.available = false;

  await withServer(engine, async (baseUrl) => {
    const { status, body } = await postJson(baseUrl, '/api/analyze', { fen: MATE });
    assert.equal(status, 200);

    const parsed = apiResponseSchema(analyzeResultSchema).safeParse(body);
    assert.equal(parsed.success, true);
    if (!parsed.success || !parsed.data.ok) {
      assert.fail('终局分析返回了失败响应');
    }

    assert.equal(parsed.data.data.best, null);
    assert.equal(parsed.data.data.score?.type, 'mate');
    assert.equal(parsed.data.data.score?.value, 1);
    assert.equal(parsed.data.data.stats.depth, 0);
  });

  assert.equal(engine.calls.length, 0);
});

test('POST /api/analyze maps engine timeouts and failures', async () => {
  const timeoutEngine = new FakeEngine();
  timeoutEngine.failure = new EngineError('ENGINE_TIMEOUT', '分析超时');

  await withServer(timeoutEngine, async (baseUrl) => {
    const { status, body } = await postJson(baseUrl, '/api/analyze', { fen: START });
    assert.equal(status, 504);
    assert.equal(errorCodeOf(body), 'ENGINE_TIMEOUT');
  });

  const brokenEngine = new FakeEngine();
  brokenEngine.failure = new EngineError('ENGINE_ERROR', '引擎崩了');

  await withServer(brokenEngine, async (baseUrl) => {
    const { status, body } = await postJson(baseUrl, '/api/analyze', { fen: START });
    assert.equal(status, 502);
    assert.equal(errorCodeOf(body), 'ENGINE_ERROR');
  });
});
