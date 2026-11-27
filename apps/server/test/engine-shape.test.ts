import assert from 'node:assert/strict';
import test from 'node:test';

import { scoreText, shapeAnalysis, uciMovesToSan } from '../src/engine/shape.js';
import type { RawEngineResult } from '../src/engine/shape.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

function line(overrides: Partial<RawEngineResult['lines'][number]>) {
  return {
    depth: 16,
    multipv: 1,
    scoreType: 'cp' as const,
    scoreValue: 28,
    pv: ['e2e4', 'c7c5'],
    seldepth: 20,
    nodes: 1000,
    nps: 100000,
    timeMs: 10,
    ...overrides,
  };
}

test('uciMovesToSan converts UCI sequences to SAN', () => {
  assert.deepEqual(uciMovesToSan(START, ['e2e4', 'c7c5', 'g1f3']), ['e4', 'c5', 'Nf3']);
  assert.deepEqual(uciMovesToSan(START, ['e2e4', 'not-a-move']), ['e4']);
});

test('scoreText formats centipawns and mate scores', () => {
  assert.equal(scoreText(28, null), '+0.28');
  assert.equal(scoreText(-28, null), '-0.28');
  assert.equal(scoreText(0, null), '±0.00');
  assert.equal(scoreText(null, 3), '白方 3 步内将杀');
  assert.equal(scoreText(null, -3), '黑方 3 步内将杀');
  assert.equal(scoreText(null, 0), '已经将杀');
});

test('shapeAnalysis converts everything to white point of view', () => {
  const raw: RawEngineResult = {
    bestMove: 'e2e4',
    ponder: 'c7c5',
    lines: [
      line({}),
      line({ multipv: 2, scoreValue: 18, pv: ['d2d4', 'd7d5'] }),
    ],
  };

  const result = shapeAnalysis(START, raw, 16);
  assert.equal(result.turn, 'w');
  assert.deepEqual(result.score, { type: 'cp', value: 28, text: '+0.28' });
  assert.equal(result.best?.san, 'e4');
  assert.deepEqual(result.pvSan, ['e4', 'c5']);
  assert.equal(result.alternatives[0]?.rank, 2);
  assert.equal(result.alternatives[0]?.move.san, 'd4');
  assert.equal(result.stats.depth, 16);
});

test('shapeAnalysis flips the score when black is to move', () => {
  const raw: RawEngineResult = {
    bestMove: 'c7c5',
    ponder: null,
    lines: [line({ scoreValue: 50, pv: ['c7c5', 'g1f3'] })],
  };

  const result = shapeAnalysis(AFTER_E4, raw, 16);
  assert.equal(result.turn, 'b');
  assert.deepEqual(result.score, { type: 'cp', value: -50, text: '-0.50' });
  assert.equal(result.best?.san, 'c5');
  assert.deepEqual(result.pvSan, ['c5', 'Nf3']);
});

test('shapeAnalysis handles mate scores and terminal positions', () => {
  const raw: RawEngineResult = {
    bestMove: '(none)',
    ponder: null,
    lines: [line({ scoreType: 'mate', scoreValue: -2, pv: [] })],
  };

  const result = shapeAnalysis(AFTER_E4, raw, 16);
  assert.equal(result.best, null);
  assert.deepEqual(result.score, {
    type: 'mate',
    value: 2,
    text: '白方 2 步内将杀',
  });
});
