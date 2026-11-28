import type { Branch, GameDoc, MoveNode } from '@deepfish/contracts';

function fenParts(fen: string): string[] {
  return fen.trim().split(/\s+/);
}

/** 把一串着法排成标准 PGN 的单步片段（`1. e4` / `e5` / `1... e5`）。 */
function sequenceTokens(moves: MoveNode[], startFen: string): string[] {
  const parts = fenParts(startFen);
  let turn: 'w' | 'b' = parts[1] === 'b' ? 'b' : 'w';
  let number = Number(parts[5] ?? '1') || 1;
  const tokens: string[] = [];

  moves.forEach((move, index) => {
    if (turn === 'w') {
      tokens.push(`${number}. ${move.san}`);
    } else {
      tokens.push(index === 0 ? `${number}... ${move.san}` : move.san);
    }
    if (turn === 'b') number += 1;
    turn = turn === 'w' ? 'b' : 'w';
  });

  return tokens;
}

function headerLines(headers: Record<string, string>, result: GameDoc['result']): string[] {
  const merged: Record<string, string> = { ...headers };
  merged.Result = result;
  return Object.entries(merged)
    .filter(([key, value]) => key && value !== undefined && value !== null)
    .map(([key, value]) => `[${key} "${String(value).replace(/"/g, '\\"')}"]`);
}

/**
 * 导出主线 + 单层支线的 PGN。
 * 支线写成标准变着：`1. e4 (1. d4 d5) 1... e5`。
 */
export function buildPgnWithVariation(game: GameDoc, branch: Branch | null): string {
  const main = sequenceTokens(game.moves, game.startFen);
  let movetext = main.join(' ');

  if (branch && branch.moves.length > 0 && branch.atPly >= -1) {
    const branchTokens = sequenceTokens(branch.moves, branchBaseFen(game, branch));
    const variation = `(${branchTokens.join(' ')})`;

    if (branch.atPly < 0) {
      movetext = `${variation} ${movetext}`.trim();
    } else if (branch.atPly < main.length) {
      const before = main.slice(0, branch.atPly + 1);
      const after = main.slice(branch.atPly + 1);
      movetext = [...before, variation, ...after].join(' ');
    } else {
      movetext = [movetext, variation].join(' ').trim();
    }
  }

  const body = movetext ? `${movetext} ${game.result}` : game.result;
  const headers = headerLines(game.headers, game.result);
  return `${headers.join('\n')}\n\n${body}\n`;
}

/** 支线的起点局面：从主线第 atPly 步之后接出。 */
export function branchBaseFen(game: GameDoc, branch: Branch): string {
  if (branch.atPly < 0) return game.startFen;
  return game.moves[branch.atPly]?.afterFen ?? game.startFen;
}
