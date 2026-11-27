import type { MoveNode } from '@deepfish/contracts';

export interface MoveRow {
  /** 完整回合号（从 1 开始） */
  number: number;
  white: { index: number; move: MoveNode } | null;
  black: { index: number; move: MoveNode } | null;
}

/**
 * 按完整回合把主线着法分组。
 * 尊重 startFen 的第 2 个字段（轮到谁）和第 6 个字段（第几回合），
 * 所以从黑方或中局开始的棋谱也能得到正确的回合号。
 */
export function groupMoves(
  startFen: string,
  moves: ReadonlyArray<MoveNode>,
): MoveRow[] {
  const fields = startFen.trim().split(/\s+/);
  const startTurn = fields[1] === 'b' ? 'b' : 'w';
  const startNumber = Number(fields[5]) || 1;
  const offset = startTurn === 'b' ? 1 : 0;
  const rows: MoveRow[] = [];

  moves.forEach((move, index) => {
    const number = startNumber + Math.floor((index + offset) / 2);
    const color = startTurn === 'w'
      ? (index % 2 === 0 ? 'w' : 'b')
      : (index % 2 === 0 ? 'b' : 'w');

    let row = rows[rows.length - 1];
    if (!row || row.number !== number) {
      row = { number, white: null, black: null };
      rows.push(row);
    }

    if (color === 'w') row.white = { index, move };
    else row.black = { index, move };
  });

  return rows;
}
