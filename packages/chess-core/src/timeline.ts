import { Chess } from 'chess.js';
import type { Color, PieceSymbol } from 'chess.js';

import type { MoveNode } from '@deepfish/contracts';

const FILES = 'abcdefgh';

export interface TimelinePiece {
  id: number;
  color: Color;
  type: PieceSymbol;
  square: string;
}

interface TrackedPiece {
  id: number;
  color: Color;
  type: PieceSymbol;
  square: string | null;
}

export type TimelineFrame = TimelinePiece[];

export interface TimelineVerification {
  ok: boolean;
  issues: string[];
}

export interface CaptureLedger {
  byWhite: PieceSymbol[];
  byBlack: PieceSymbol[];
  whiteValue: number;
  blackValue: number;
  diff: number;
}

type MoveForTimeline = Pick<MoveNode, 'from' | 'to' | 'flags' | 'promotion'>;
type MoveForVerification = Pick<MoveNode, 'san' | 'afterFen'>;

/**
 * 给每个棋子发一张身份证，并算出它每一步在哪。
 *
 * frames[k] 表示第 k-1 步走完之后所有棋子的位置：
 *   frames[0]      开局
 *   frames[1]      第 1 步走完
 *   frames[cursor+1] 当前这一步
 *
 * idBase 是给支线用的：主线从 1 开始，支线换一个号段，避免两条线的棋子撞号。
 */
export function buildTimeline(
  startFen: string,
  moves: ReadonlyArray<MoveForTimeline>,
  idBase = 0,
): TimelineFrame[] {
  const pieces = new Map<number, TrackedPiece>();
  const occupied = new Map<string, number>();
  let nextId = idBase + 1;

  for (const row of new Chess(startFen).board()) {
    for (const cell of row) {
      if (!cell) continue;
      const id = nextId++;
      pieces.set(id, { id, color: cell.color, type: cell.type, square: cell.square });
      occupied.set(cell.square, id);
    }
  }

  const frames: TimelineFrame[] = [snapshot()];

  for (const move of moves) {
    applyMove(move);
    frames.push(snapshot());
  }

  return frames;

  function snapshot(): TimelineFrame {
    const frame: TimelineFrame = [];
    for (const piece of pieces.values()) {
      if (!piece.square) continue;
      frame.push({
        id: piece.id,
        color: piece.color,
        type: piece.type,
        square: piece.square,
      });
    }
    return frame;
  }

  function removeAt(square: string): void {
    const id = occupied.get(square);
    if (id === undefined) return;
    occupied.delete(square);
    const piece = pieces.get(id);
    if (piece) piece.square = null;
  }

  function moveFromTo(from: string, to: string): void {
    const id = occupied.get(from);
    if (id === undefined) return;
    occupied.delete(from);
    occupied.set(to, id);
    const piece = pieces.get(id);
    if (piece) piece.square = to;
  }

  function applyMove(move: MoveForTimeline): void {
    const rank = move.from.charAt(1);
    const flags = move.flags || '';

    removeAt(move.to);
    if (flags.includes('e')) removeAt(move.to.charAt(0) + rank);

    moveFromTo(move.from, move.to);

    if (flags.includes('p') && move.promotion) {
      const id = occupied.get(move.to);
      const piece = id === undefined ? null : pieces.get(id);
      if (piece) piece.type = move.promotion;
    }

    if (flags.includes('k')) moveFromTo(`h${rank}`, `f${rank}`);
    if (flags.includes('q')) moveFromTo(`a${rank}`, `d${rank}`);
  }
}

/**
 * 自检：算出来的每一帧，是不是真的和 FEN 一模一样？
 *
 * 易位、吃过路兵、升变只要有一处算错，动画就会把棋子送到错误的格子上，
 * 而且看起来还挺顺滑。宁可关掉动画，也不能动错。
 */
export function verifyTimeline(
  frames: ReadonlyArray<TimelineFrame>,
  startFen: string,
  moves: ReadonlyArray<MoveForVerification>,
): TimelineVerification {
  const issues: string[] = [];

  function compare(label: string, frame: TimelineFrame, fen: string): void {
    const board = new Chess(fen).board();
    const expected = new Map<string, string>();
    for (const row of board) {
      for (const cell of row) {
        if (cell) expected.set(cell.square, `${cell.color}${cell.type}`);
      }
    }

    const actual = new Map<string, string>();
    for (const piece of frame) actual.set(piece.square, `${piece.color}${piece.type}`);

    if (expected.size !== actual.size) {
      issues.push(`${label}：棋子个数对不上（应为 ${expected.size}，实为 ${actual.size}）`);
      return;
    }

    for (const [square, description] of expected) {
      if (actual.get(square) !== description) {
        issues.push(`${label}：${square} 应该是 ${description}，实际是 ${actual.get(square) ?? '空的'}`);
      }
    }

    if (actual.size !== frame.length) {
      issues.push(`${label}：有棋子重叠在同一格上`);
    }
  }

  const firstFrame = frames[0];
  if (firstFrame) compare('开局', firstFrame, startFen);
  else issues.push('开局：没有时间线帧');

  for (let index = 0; index < moves.length; index++) {
    const move = moves[index];
    const frame = frames[index + 1];
    if (!move) continue;

    if (!frame) {
      issues.push(`第 ${index + 1} 步（${move.san}）：没有对应的时间线帧`);
      continue;
    }
    if (!move.afterFen) {
      issues.push(`第 ${index + 1} 步（${move.san}）：缺少 afterFen`);
      continue;
    }
    compare(`第 ${index + 1} 步（${move.san}）`, frame, move.afterFen);
  }

  return { ok: issues.length === 0, issues: issues.slice(0, 5) };
}

/** 格子在棋盘上的行列（0,0 是屏幕左上角那一格） */
export function squareToRowCol(
  square: string,
  flipped = false,
): { col: number; row: number } {
  const col = FILES.indexOf(square.charAt(0));
  const row = 8 - Number(square.charAt(1));
  if (!flipped) return { col, row };
  return { col: 7 - col, row: 7 - row };
}

/** 兵 1、马/象 3、车 5、后 9 —— 只用来算吃子账，和引擎评分无关 */
export const PIECE_VALUE: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const CAPTURE_ORDER: Record<PieceSymbol, number> = {
  q: 0,
  r: 1,
  b: 2,
  n: 3,
  p: 4,
  k: 5,
};

/**
 * 双方各吃掉了对方什么。
 *
 * 走身份那条线（时间线里的 id）：一个 id 从某一帧开始不见了 = 它被吃了，
 * 被吃时是什么子以**上一帧**为准。这样升变过的兵后来被吃，也能记成一个后。
 */
function finalizeLedger(byWhite: PieceSymbol[], byBlack: PieceSymbol[]): CaptureLedger {
  const sortFn = (a: PieceSymbol, b: PieceSymbol): number =>
    (CAPTURE_ORDER[a] ?? 9) - (CAPTURE_ORDER[b] ?? 9);
  byWhite.sort(sortFn);
  byBlack.sort(sortFn);

  const sum = (list: PieceSymbol[]): number =>
    list.reduce((total, type) => total + (PIECE_VALUE[type] ?? 0), 0);

  const whiteValue = sum(byWhite);
  const blackValue = sum(byBlack);

  return {
    byWhite,
    byBlack,
    whiteValue,
    blackValue,
    diff: whiteValue - blackValue,
  };
}

export function captureLedger(
  frames: ReadonlyArray<TimelineFrame>,
  index: number,
): CaptureLedger {
  const maxIndex = Math.max(frames.length - 1, 0);
  const upto = Math.min(Math.max(Number(index) || 0, 0), maxIndex);
  const byWhite: PieceSymbol[] = [];
  const byBlack: PieceSymbol[] = [];

  function lost(frame: TimelineFrame | undefined, next: TimelineFrame | undefined): Array<{ color: Color; type: PieceSymbol }> {
    const alive = new Set((next ?? []).map((piece) => piece.id));
    const result: Array<{ color: Color; type: PieceSymbol }> = [];
    for (const piece of frame ?? []) {
      if (alive.has(piece.id)) continue;
      result.push({ color: piece.color, type: piece.type });
    }
    return result;
  }

  for (let step = 0; step < upto; step++) {
    for (const piece of lost(frames[step], frames[step + 1])) {
      (piece.color === 'b' ? byWhite : byBlack).push(piece.type);
    }
  }

  return finalizeLedger(byWhite, byBlack);
}

/**
 * 支线的吃子账要接在主线后面，而不是从支线起点重新算。
 * 把主线到支线分叉点为止的账，和支线内部吃掉的子合在一起。
 */
export function mergeCaptureLedgers(
  ...ledgers: ReadonlyArray<CaptureLedger | null | undefined>
): CaptureLedger {
  const byWhite: PieceSymbol[] = [];
  const byBlack: PieceSymbol[] = [];
  for (const ledger of ledgers) {
    if (!ledger) continue;
    byWhite.push(...ledger.byWhite);
    byBlack.push(...ledger.byBlack);
  }
  return finalizeLedger(byWhite, byBlack);
}
