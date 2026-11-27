import assert from 'node:assert/strict';
import test from 'node:test';

import { parsePgn } from '../src/index.js';
import { groupMoves } from '../src/notation.js';

function parseOk(text: string) {
  const result = parsePgn(text);
  assert.ok(result.ok, result.ok ? '' : result.error);
  return result;
}

test('groups a white-to-move game into full moves', () => {
  const game = parseOk('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6');
  const rows = groupMoves(game.startFen, game.moves);

  assert.equal(rows.length, 3);
  assert.equal(rows[0]?.number, 1);
  assert.equal(rows[0]?.white?.move.san, 'e4');
  assert.equal(rows[0]?.black?.move.san, 'e5');
  assert.equal(rows[2]?.white?.move.san, 'Bb5');
  assert.equal(rows[2]?.black?.move.san, 'a6');
});

test('groups a black-to-move FEN with the correct move number', () => {
  const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  const game = parseOk(`[FEN "${fen}"]
[SetUp "1"]

1... c5 2. Nf3 d6`);

  const rows = groupMoves(game.startFen, game.moves);
  assert.equal(rows.length, 2);
  assert.equal(rows[0]?.number, 1);
  assert.equal(rows[0]?.white, null);
  assert.equal(rows[0]?.black?.move.san, 'c5');
  assert.equal(rows[1]?.number, 2);
  assert.equal(rows[1]?.white?.move.san, 'Nf3');
  assert.equal(rows[1]?.black?.move.san, 'd6');
});
