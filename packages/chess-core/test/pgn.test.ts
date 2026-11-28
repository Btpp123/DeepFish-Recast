import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { DEFAULT_POSITION } from 'chess.js';

import { parsePgn } from '../src/index.js';

function fixture(name: string): string {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
}

test('parses a simple PGN into move nodes', () => {
  const result = parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6');
  assert.ok(result.ok, result.ok ? '' : result.error);

  assert.equal(result.moves.length, 6);
  assert.equal(result.moves[0]?.san, 'e4');
  assert.equal(result.moves[5]?.san, 'a6');
  assert.equal(result.startFen, DEFAULT_POSITION);
  assert.equal(result.result, '*');
  assert.equal(result.stats.annotated, 0);
  assert.equal(result.moves[0]?.annotation.source, 'none');
  assert.equal(result.moves[0]?.annotation.evalCp, null);
  assert.equal(result.moves[0]?.afterFen.split(/\s+/).length, 6);
});

test('rejects empty and illegal PGN', () => {
  const empty = parsePgn('   ');
  assert.equal(empty.ok, false);
  if (!empty.ok) assert.match(empty.error, /空/);

  const illegal = parsePgn('1. e4 e5 2. Qxf7');
  assert.equal(illegal.ok, false);
  if (!illegal.ok) assert.ok(illegal.error.length > 0);
});

test('parses lichess double annotations and aligns them with moves', () => {
  const result = parsePgn(fixture('sample1.pgn'));
  assert.ok(result.ok, result.ok ? '' : result.error);

  assert.equal(result.result, '1-0');
  assert.equal(result.moves.length, 51);
  assert.equal(result.stats.annotated, result.moves.length);
  assert.ok(result.stats.blunders >= 3);
  assert.ok(result.stats.droppedVariations > 0);

  const first = result.moves[0];
  assert.ok(first);
  assert.equal(first.san, 'd4');
  assert.equal(first.annotation.evalCp, 0.15);
  assert.equal(first.annotation.clkText, '0:15:00');
  assert.equal(first.annotation.clkMs, 15 * 60 * 1000);

  const inaccurate = result.moves[13];
  assert.ok(inaccurate);
  assert.equal(inaccurate.san, 'bxa6');
  assert.equal(inaccurate.annotation.quality, 'inaccuracy');
  assert.equal(inaccurate.annotation.evalCp, 0.35);
  assert.equal(inaccurate.annotation.bestMove, 'Qxa6');
  assert.equal(inaccurate.annotation.evalBefore, -0.5);

  const mistake = result.moves[14];
  assert.ok(mistake);
  assert.equal(mistake.san, 'b3');
  assert.equal(mistake.annotation.quality, 'mistake');
  assert.equal(mistake.annotation.evalCp, -1.16);
  assert.equal(mistake.annotation.bestMove, 'Na4');

  const last = result.moves[result.moves.length - 1];
  assert.ok(last);
  assert.equal(last.san, 'Ra8+');
  assert.equal(last.annotation.evalMate, 1);
  assert.match(last.annotation.comment ?? '', /Black resigns/);
});

test('parses a FEN header and starts from that position', () => {
  const fen = '4k3/8/8/8/8/8/P7/4K3 w - - 0 1';
  const pgn = `[FEN "${fen}"]
[SetUp "1"]

1. a4 Kd7 2. a5 Kc6 3. a6 Kb6 4. a7 Kb7 5. a8=Q+ Kxa8`;

  const result = parsePgn(pgn);
  assert.ok(result.ok, result.ok ? '' : result.error);
  assert.equal(result.startFen, fen);
  assert.equal(result.moves.length, 10);
  assert.equal(result.moves[0]?.san, 'a4');
});

test('keeps the main line and exposes a single-level variation', () => {
  const result = parsePgn('1. e4 (1. d4 d5) e5 2. Nf3');
  assert.ok(result.ok, result.ok ? '' : result.error);
  assert.equal(result.moves.length, 3);
  assert.deepEqual(result.moves.map((move) => move.san), ['e4', 'e5', 'Nf3']);
  assert.ok(result.stats.droppedVariations > 0);
  assert.equal(result.variations?.length, 1);
  assert.equal(result.variations?.[0]?.atPly, -1);
  assert.deepEqual(result.variations?.[0]?.moves.map((move) => move.san), ['d4', 'd5']);
});

test('reads result from movetext before the header default', () => {
  const result = parsePgn('[Result "*"]\n\n1. e4 e5 1-0');
  assert.ok(result.ok, result.ok ? '' : result.error);
  assert.equal(result.result, '1-0');
});

test('parses the 102-ply endgame sample', () => {
  const result = parsePgn(fixture('sample3.pgn'));
  assert.ok(result.ok, result.ok ? '' : result.error);

  assert.equal(result.moves.length, 102);
  assert.equal(result.result, '0-1');
  assert.ok(result.stats.annotated > 90);
  const kh5 = result.moves[98];
  assert.ok(kh5);
  assert.equal(kh5.san, 'Kh5');
  assert.equal(kh5.annotation.quality, 'blunder');
});

test('keeps promotion metadata for timeline use', () => {
  const result = parsePgn(fixture('sample2.pgn'));
  assert.ok(result.ok, result.ok ? '' : result.error);

  assert.equal(result.moves.length, 31);
  const last = result.moves[result.moves.length - 1];
  assert.ok(last);
  assert.equal(last.san, 'b8=N#');
  assert.equal(last.promotion, 'n');
  assert.ok(last.flags.includes('p'));
  assert.ok(last.uci.endsWith('n'));
});
