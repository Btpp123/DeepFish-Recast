import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { DEFAULT_POSITION } from 'chess.js';

import {
  buildTimeline,
  captureLedger,
  mergeCaptureLedgers,
  parsePgn,
  PIECE_VALUE,
  squareToRowCol,
  verifyTimeline,
} from '../src/index.js';

function fixture(name: string): string {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
}

function parseOk(text: string) {
  const result = parsePgn(text);
  assert.ok(result.ok, result.ok ? '' : result.error);
  return result;
}

test('start position has 32 pieces in one frame', () => {
  const frames = buildTimeline(DEFAULT_POSITION, []);
  assert.equal(frames.length, 1);
  assert.equal(frames[0]?.length, 32);
});

test('sample2 timeline verifies castling and promotion', () => {
  const game = parseOk(fixture('sample2.pgn'));
  const frames = buildTimeline(game.startFen, game.moves);

  assert.equal(frames.length, game.moves.length + 1);
  const check = verifyTimeline(frames, game.startFen, game.moves);
  assert.deepEqual(check, { ok: true, issues: [] });

  const afterBlackCastle = frames[10];
  assert.ok(afterBlackCastle);
  assert.equal(afterBlackCastle.find((piece) => piece.color === 'b' && piece.type === 'k')?.square, 'c8');
  assert.ok(afterBlackCastle.some((piece) => piece.color === 'b' && piece.type === 'r' && piece.square === 'd8'));

  const afterWhiteCastle = frames[20];
  assert.ok(afterWhiteCastle);
  assert.equal(afterWhiteCastle.find((piece) => piece.color === 'w' && piece.type === 'k')?.square, 'g1');
  assert.ok(afterWhiteCastle.some((piece) => piece.color === 'w' && piece.type === 'r' && piece.square === 'f1'));

  const last = frames[frames.length - 1];
  assert.ok(last);
  const promoted = last.find((piece) => piece.square === 'b8');
  assert.equal(promoted?.color, 'w');
  assert.equal(promoted?.type, 'n');
});

test('long endgame sample verifies frame by frame', () => {
  const game = parseOk(fixture('sample3.pgn'));
  const frames = buildTimeline(game.startFen, game.moves);
  assert.equal(frames.length, 103);
  assert.deepEqual(verifyTimeline(frames, game.startFen, game.moves), {
    ok: true,
    issues: [],
  });
});

test('en passant removes the pawn behind the target square', () => {
  const game = parseOk('1. e4 a6 2. e5 d5 3. exd6');
  const third = game.moves[4];
  assert.ok(third);
  assert.ok(third.flags.includes('e'));

  const frames = buildTimeline(game.startFen, game.moves);
  const check = verifyTimeline(frames, game.startFen, game.moves);
  assert.deepEqual(check, { ok: true, issues: [] });

  const last = frames[frames.length - 1];
  assert.ok(last);
  assert.ok(last.some((piece) => piece.color === 'w' && piece.type === 'p' && piece.square === 'd6'));
  assert.equal(last.some((piece) => piece.square === 'd5'), false);
});

test('capture ledger tracks both sides and material difference', () => {
  const game = parseOk('1. e4 d5 2. exd5 Qxd5');
  const frames = buildTimeline(game.startFen, game.moves);

  const afterWhiteCapture = captureLedger(frames, 3);
  assert.deepEqual(afterWhiteCapture.byWhite, ['p']);
  assert.deepEqual(afterWhiteCapture.byBlack, []);
  assert.equal(afterWhiteCapture.diff, PIECE_VALUE.p);

  const afterBlackRecapture = captureLedger(frames, 4);
  assert.deepEqual(afterBlackRecapture.byWhite, ['p']);
  assert.deepEqual(afterBlackRecapture.byBlack, ['p']);
  assert.equal(afterBlackRecapture.diff, 0);
});

test('a branch ledger inherits the mainline captures before the branch point', () => {
  const game = parseOk('1. e4 d5 2. exd5 Qxd5');
  const frames = buildTimeline(game.startFen, game.moves);
  assert.ok(game.moves[2]?.afterFen);

  // 从白方 exd5 之后接出支线，支线里黑方 Qxd5 吃回。
  const branch = buildTimeline(game.moves[2].afterFen, [game.moves[3]!], 1000);
  const branchOnly = captureLedger(branch, 1);
  assert.deepEqual(branchOnly.byWhite, []);
  assert.deepEqual(branchOnly.byBlack, ['p']);

  const combined = mergeCaptureLedgers(
    captureLedger(frames, 3),
    branchOnly,
  );
  assert.deepEqual(combined.byWhite, ['p']);
  assert.deepEqual(combined.byBlack, ['p']);
  assert.equal(combined.diff, 0);
});

test('squareToRowCol mirrors with the board', () => {
  assert.deepEqual(squareToRowCol('a8'), { col: 0, row: 0 });
  assert.deepEqual(squareToRowCol('h1'), { col: 7, row: 7 });
  assert.deepEqual(squareToRowCol('a8', true), { col: 7, row: 7 });
  assert.deepEqual(squareToRowCol('h1', true), { col: 0, row: 0 });
});
