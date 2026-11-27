import { Chess } from 'chess.js';

import type {
  AnalyzeResult,
  EngineLine,
  EngineMove,
  Score,
} from '@deepfish/contracts';

export interface RawEngineLine {
  depth: number;
  multipv: number;
  scoreType: 'cp' | 'mate';
  scoreValue: number;
  pv: string[];
  seldepth: number;
  nodes: number;
  nps: number;
  timeMs: number;
}

export interface RawEngineResult {
  bestMove: string | null;
  ponder: string | null;
  lines: RawEngineLine[];
}

export function turnOf(fen: string): 'w' | 'b' {
  return fen.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';
}

/**
 * 把 UCI 着法串转成人看得懂的 SAN。
 * 鳕鱼说的是 e2e4 / e7e8q，我们用 chess.js 按规则重走一遍。
 */
export function uciMovesToSan(fen: string, uciMoves: readonly string[]): string[] {
  const game = new Chess(fen);
  const sans: string[] = [];

  for (const uci of uciMoves) {
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) break;
    const move = {
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      ...(uci.length === 5 ? { promotion: uci.charAt(4) } : {}),
    };
    try {
      const played = game.move(move);
      sans.push(played.san);
    } catch {
      break;
    }
  }

  return sans;
}

/** 把分数说成人话。cp 是厘兵，100 = 一个兵；分数一律白方视角。 */
export function scoreText(cp: number | null, mate: number | null): string {
  if (mate !== null && mate !== undefined) {
    if (mate === 0) return '已经将杀';
    return mate > 0
      ? `白方 ${mate} 步内将杀`
      : `黑方 ${Math.abs(mate)} 步内将杀`;
  }
  if (cp === null || cp === undefined) return '—';

  const pawns = cp / 100;
  const shown = Math.abs(pawns) >= 10 ? Math.round(pawns) : pawns.toFixed(2);
  const sign = pawns > 0 ? '+' : pawns < 0 ? '' : '±';
  return `${sign}${shown}`;
}

function toEngineMove(fen: string, uci: string | undefined): EngineMove | null {
  if (!uci) return null;
  const san = uciMovesToSan(fen, [uci])[0];
  if (!san) return null;
  return {
    uci,
    san,
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
  };
}

function scoreFromLine(line: RawEngineLine, sign: number): Score {
  if (line.scoreType === 'cp') {
    const value = line.scoreValue * sign;
    return { type: 'cp', value, text: scoreText(value, null) };
  }
  const value = line.scoreValue * sign;
  return { type: 'mate', value, text: scoreText(null, value) };
}

/**
 * 把引擎原始输出整成前端直接可用的 AnalyzeResult。
 * 关键约定：所有分数统一翻成白方视角。
 */
export function shapeAnalysis(
  fen: string,
  raw: RawEngineResult,
  requestedDepth: number,
): AnalyzeResult {
  const turn = turnOf(fen);
  const sign = turn === 'b' ? -1 : 1;
  const main = raw.lines.find((line) => line.multipv === 1) ?? raw.lines[0] ?? null;

  const score = main ? scoreFromLine(main, sign) : null;
  const bestUci = raw.bestMove && raw.bestMove !== '(none)' ? raw.bestMove : null;
  const best = toEngineMove(fen, bestUci ?? undefined);
  const pvSan = main ? uciMovesToSan(fen, main.pv) : [];

  const alternatives: EngineLine[] = raw.lines
    .filter((line) => line.multipv > 1)
    .sort((a, b) => a.multipv - b.multipv)
    .flatMap((line) => {
      const move = toEngineMove(fen, line.pv[0]);
      if (!move) return [];
      return [{
        rank: line.multipv,
        move,
        score: scoreFromLine(line, sign),
        pvSan: uciMovesToSan(fen, line.pv),
      }];
    });

  return {
    fen,
    turn,
    score,
    best,
    pvSan,
    alternatives,
    stats: {
      depth: main ? main.depth : requestedDepth,
      seldepth: main ? main.seldepth : null,
      nodes: main ? main.nodes : null,
      nps: main ? main.nps : null,
      timeMs: main ? main.timeMs : null,
      wallMs: 0,
    },
  };
}
