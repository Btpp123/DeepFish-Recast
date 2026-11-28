import assert from 'node:assert/strict';
import test from 'node:test';

import { buildPgnWithVariation } from '../src/export.js';
import { parsePgn } from '../src/pgn.js';

function gameOf(pgn: string) {
  const parsed = parsePgn(pgn);
  if (!parsed.ok) throw new Error(parsed.error);
  return {
    headers: parsed.headers,
    startFen: parsed.startFen,
    result: parsed.result,
    moves: parsed.moves,
    source: 'paste' as const,
  };
}

test('exports the mainline when there is no branch', () => {
  const game = gameOf('1. e4 e5 2. Nf3 Nc6 1-0');
  const pgn = buildPgnWithVariation(game, null);
  assert.match(pgn, /\[Result "1-0"\]/);
  assert.match(pgn, /1\. e4 e5 2\. Nf3 Nc6 1-0/);
  assert.doesNotMatch(pgn, /\(/);
});

test('writes a branch from a white-to-move position as a PGN variation', () => {
  const game = gameOf('1. e4 e5 2. Nf3 Nc6 1-0');
  const branch = {
    id: 1,
    atPly: -1,
    moves: gameOf('1. d4 d5 2. c4').moves,
  };
  const pgn = buildPgnWithVariation(game, branch);
  assert.match(pgn, /\(1\. d4 d5 2\. c4\) 1\. e4 e5/);
});

test('writes a branch from a black-to-move position with 1... numbering', () => {
  const game = gameOf('1. e4 e5 2. Nf3 Nc6 1-0');
  const branch = {
    id: 1,
    atPly: 0,
    moves: gameOf('1. e4 c5 2. Nf3').moves.slice(1),
  };
  const pgn = buildPgnWithVariation(game, branch);
  assert.match(pgn, /1\. e4 \(1\.\.\. c5 2\. Nf3\) e5 2\. Nf3 Nc6/);
});

test('an exported variation can be parsed back', () => {
  const game = gameOf('1. e4 e5 2. Nf3 Nc6 1-0');
  const branch = {
    id: 1,
    atPly: 0,
    moves: gameOf('1. e4 c5 2. Nf3').moves.slice(1),
  };
  const parsed = parsePgn(buildPgnWithVariation(game, branch));
  if (!parsed.ok) throw new Error(parsed.error);
  assert.equal(parsed.variations?.[0]?.atPly, 0);
  assert.deepEqual(parsed.variations?.[0]?.moves.map((move) => move.san), ['c5', 'Nf3']);
});
