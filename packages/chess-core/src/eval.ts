import type { Chess } from 'chess.js';

export type EvalSide = 'w' | 'b' | 'eq';

export interface TerminalScore {
  scoreCp: number | null;
  scoreMate: number | null;
  scoreText: string;
}

export interface ScorePair {
  scoreCp?: number | null;
  scoreMate?: number | null;
}

/**
 * 把引擎分数压到 -1 ~ +1。正数永远代表白方占优。
 * 小优势看得清楚，大优势自动压扁，永远不会冲出画面。
 */
export function normFromScore(
  scoreCp: number | null | undefined,
  scoreMate: number | null | undefined,
): number | null {
  if (scoreMate !== null && scoreMate !== undefined) {
    if (scoreMate === 0) return 0;
    return scoreMate > 0 ? 1 : -1;
  }
  if (scoreCp === null || scoreCp === undefined) return null;
  return Math.tanh(scoreCp / 400);
}

/** 白方占了多少（0 ~ 1），局势条按这个数字填色 */
export function whiteFraction(norm: number | null | undefined): number {
  if (norm === null || norm === undefined) return 0.5;
  const clamped = Math.max(-1, Math.min(1, norm));
  return (clamped + 1) / 2;
}

/**
 * 短评分：
 *   +1.3 白方多 1.3 个兵
 *   -0.6 黑方多 0.6 个兵
 *   ±0.0 基本均势
 *   #5   白方 5 步内将杀
 *   #-3  黑方 3 步内将杀
 *   =    和棋
 */
export function compactScore(
  scoreCp: number | null | undefined,
  scoreMate: number | null | undefined,
): string {
  if (scoreMate !== null && scoreMate !== undefined) {
    if (scoreMate === 0) return '=';
    return `#${scoreMate}`;
  }
  if (scoreCp === null || scoreCp === undefined) return '…';

  const pawns = scoreCp / 100;
  const abs = Math.abs(pawns);
  const shown = abs >= 10 ? String(Math.round(abs)) : abs.toFixed(1);
  const sign = pawns > 0.05 ? '+' : pawns < -0.05 ? '-' : '±';
  return `${sign}${shown}`;
}

/** 终局局面本地判定：引擎没有着法可走，但谁赢是确定的 */
export function terminalScore(game: Chess): TerminalScore | null {
  if (!game.isGameOver()) return null;

  if (game.isCheckmate()) {
    const whiteWins = game.turn() === 'b';
    return {
      scoreCp: null,
      scoreMate: whiteWins ? 1 : -1,
      scoreText: whiteWins ? '白方将杀获胜' : '黑方将杀获胜',
    };
  }
  if (game.isStalemate()) return { scoreCp: 0, scoreMate: null, scoreText: '逼和（和棋）' };
  if (game.isThreefoldRepetition()) {
    return { scoreCp: 0, scoreMate: null, scoreText: '三次重复（和棋）' };
  }
  if (game.isInsufficientMaterial()) {
    return { scoreCp: 0, scoreMate: null, scoreText: '子力不足（和棋）' };
  }
  return { scoreCp: 0, scoreMate: null, scoreText: '和棋（50 回合规则）' };
}

/** 谁占优：'w' | 'b' | 'eq'。门槛 0.8 个兵。 */
export function sideOf(
  scoreCp: number | null | undefined,
  scoreMate: number | null | undefined,
): EvalSide {
  if (scoreMate !== null && scoreMate !== undefined) {
    return scoreMate > 0 ? 'w' : scoreMate < 0 ? 'b' : 'eq';
  }
  if (scoreCp === null || scoreCp === undefined) return 'eq';
  if (scoreCp > 80) return 'w';
  if (scoreCp < -80) return 'b';
  return 'eq';
}

/** 给界面用的一句话评价 */
export function evalLabel(
  scoreCp: number | null | undefined,
  scoreMate: number | null | undefined,
): string {
  if (scoreMate !== null && scoreMate !== undefined) {
    if (scoreMate > 0) return '白方胜势';
    if (scoreMate < 0) return '黑方胜势';
    return '和棋';
  }
  if (scoreCp === null || scoreCp === undefined) return '';
  if (scoreCp > 80) return '白方占优';
  if (scoreCp < -80) return '黑方占优';
  return '大致均势';
}

/**
 * 次优选比首选差多少。
 *
 * 只要有一边是杀棋分，量纲就不一样，宁可少说一句，也不给假数字。
 * 视角取绝对值：引擎首选本来就是对走棋方最好的，差值对谁走都一样。
 */
export function gapVsBest(
  best: ScorePair | null | undefined,
  alternative: ScorePair | null | undefined,
): string {
  const bestMate = best?.scoreMate ?? null;
  const altMate = alternative?.scoreMate ?? null;

  if (bestMate !== null) return '首选就是杀棋，这里没法比';
  if (altMate !== null) return '';

  const bestCp = best?.scoreCp ?? null;
  const altCp = alternative?.scoreCp ?? null;
  if (bestCp === null || altCp === null) return '';

  const delta = Math.abs(bestCp - altCp) / 100;
  if (delta < 0.01) return '和首选基本一样';
  return `比首选差约 ${delta.toFixed(2)} 个兵`;
}
