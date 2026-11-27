import assert from 'node:assert/strict';
import test from 'node:test';

import { Chess } from 'chess.js';

import {
  compactScore,
  evalLabel,
  gapVsBest,
  normFromScore,
  sideOf,
  terminalScore,
  whiteFraction,
} from '../src/index.js';

test('normFromScore compresses centipawns and saturates mate scores', () => {
  assert.equal(normFromScore(0, null), 0);
  assert.ok(Math.abs((normFromScore(100, null) ?? 0) - Math.tanh(0.25)) < 1e-12);
  assert.ok((normFromScore(1000, null) ?? 0) > 0.98);
  assert.equal(normFromScore(null, 3), 1);
  assert.equal(normFromScore(null, -3), -1);
  assert.equal(normFromScore(null, 0), 0);
  assert.equal(normFromScore(null, null), null);
});

test('whiteFraction maps -1..1 to 0..1', () => {
  assert.equal(whiteFraction(null), 0.5);
  assert.equal(whiteFraction(0), 0.5);
  assert.equal(whiteFraction(1), 1);
  assert.equal(whiteFraction(-1), 0);
  assert.equal(whiteFraction(2), 1);
  assert.equal(whiteFraction(-2), 0);
});

test('compactScore uses pawns and mate shorthand', () => {
  assert.equal(compactScore(0, null), '±0.0');
  assert.equal(compactScore(130, null), '+1.3');
  assert.equal(compactScore(-60, null), '-0.6');
  assert.equal(compactScore(1000, null), '+10');
  assert.equal(compactScore(null, 3), '#3');
  assert.equal(compactScore(null, -3), '#-3');
  assert.equal(compactScore(null, 0), '=');
  assert.equal(compactScore(null, null), '…');
});

test('terminalScore detects mate, stalemate and insufficient material', () => {
  const mate = terminalScore(new Chess('7k/6Q1/5K2/8/8/8/8/8 b - - 0 1'));
  assert.deepEqual(mate, {
    scoreCp: null,
    scoreMate: 1,
    scoreText: '白方将杀获胜',
  });

  const stalemate = terminalScore(new Chess('k7/2Q5/8/8/8/8/8/7K b - - 0 1'));
  assert.deepEqual(stalemate, {
    scoreCp: 0,
    scoreMate: null,
    scoreText: '逼和（和棋）',
  });

  const bareKings = terminalScore(new Chess('8/8/8/8/8/8/4k3/4K3 w - - 0 1'));
  assert.deepEqual(bareKings, {
    scoreCp: 0,
    scoreMate: null,
    scoreText: '子力不足（和棋）',
  });

  assert.equal(terminalScore(new Chess()), null);
});

test('sideOf and evalLabel use the same 0.8 pawn threshold', () => {
  assert.equal(sideOf(81, null), 'w');
  assert.equal(sideOf(-81, null), 'b');
  assert.equal(sideOf(80, null), 'eq');
  assert.equal(sideOf(null, 2), 'w');
  assert.equal(sideOf(null, -2), 'b');
  assert.equal(sideOf(null, 0), 'eq');

  assert.equal(evalLabel(81, null), '白方占优');
  assert.equal(evalLabel(-81, null), '黑方占优');
  assert.equal(evalLabel(0, null), '大致均势');
  assert.equal(evalLabel(null, 2), '白方胜势');
  assert.equal(evalLabel(null, -2), '黑方胜势');
});

test('gapVsBest refuses to compare mate scores with centipawns', () => {
  assert.equal(
    gapVsBest({ scoreCp: 28 }, { scoreCp: 18 }),
    '比首选差约 0.10 个兵',
  );
  assert.equal(
    gapVsBest({ scoreCp: 28 }, { scoreCp: 28 }),
    '和首选基本一样',
  );
  assert.equal(
    gapVsBest({ scoreMate: 2 }, { scoreCp: 18 }),
    '首选就是杀棋，这里没法比',
  );
  assert.equal(gapVsBest({ scoreCp: 28 }, { scoreMate: 2 }), '');
  assert.equal(gapVsBest(null, null), '');
});
