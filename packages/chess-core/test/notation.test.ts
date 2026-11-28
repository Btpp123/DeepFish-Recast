import assert from 'node:assert/strict';
import test from 'node:test';

import { parsePgn } from '../src/index.js';
import { formatPvLine, groupMoves } from '../src/notation.js';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const BLACK_TO_MOVE_FEN = '2kr1bnr/ppp1pppp/2P5/8/2P5/4BB2/P4PPP/qN1Q1RK1 b - - 0 11';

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

test('formats a PV from the starting position with move numbers', () => {
  assert.equal(
    formatPvLine(['e4', 'c5', 'Nf3'], START_FEN),
    '1. e4 1... c5 2. Nf3',
  );
});

test('formats a black-to-move PV without shifting the move number', () => {
  assert.equal(
    formatPvLine(['bxc6', 'Nc3'], BLACK_TO_MOVE_FEN),
    '11... bxc6 12. Nc3',
  );
});

test('formats at most the requested number of PV moves', () => {
  assert.equal(
    formatPvLine(['e4', 'e5', 'Nf3', 'Nc6'], START_FEN, 2),
    '1. e4 1... e5',
  );
  assert.equal(formatPvLine([], START_FEN), '');
});
