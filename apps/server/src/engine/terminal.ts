import { Chess } from 'chess.js';

import type { AnalyzeResult, Score } from '@deepfish/contracts';

/** 终局不用问引擎，规则本身就能给出确定的评分。 */
export function terminalScore(fen: string): Score | null {
  const chess = new Chess(fen);
  if (!chess.isGameOver()) return null;

  if (chess.isCheckmate()) {
    const whiteWins = chess.turn() === 'b';
    return {
      type: 'mate',
      value: whiteWins ? 1 : -1,
      text: whiteWins ? '白方将杀获胜' : '黑方将杀获胜',
    };
  }
  if (chess.isStalemate()) return { type: 'cp', value: 0, text: '逼和（和棋）' };
  if (chess.isThreefoldRepetition()) {
    return { type: 'cp', value: 0, text: '三次重复（和棋）' };
  }
  if (chess.isInsufficientMaterial()) {
    return { type: 'cp', value: 0, text: '子力不足（和棋）' };
  }
  return { type: 'cp', value: 0, text: '和棋' };
}

export function terminalAnalysis(fen: string): AnalyzeResult | null {
  const score = terminalScore(fen);
  if (!score) return null;

  return {
    fen,
    turn: fen.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w',
    score,
    best: null,
    pvSan: [],
    alternatives: [],
    stats: {
      depth: 0,
      seldepth: null,
      nodes: null,
      nps: null,
      timeMs: 0,
      wallMs: 0,
    },
  };
}
