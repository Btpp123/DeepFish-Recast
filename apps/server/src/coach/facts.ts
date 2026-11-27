import { Chess } from 'chess.js';
import type { Color, PieceSymbol, Square } from 'chess.js';

import type {
  EngineLine,
  EngineSnapshot,
  Score,
} from '@deepfish/contracts';

import { terminalScore } from '../engine/terminal.js';

const PIECE_NAME: Record<PieceSymbol, string> = {
  p: '兵',
  n: '马',
  b: '象',
  r: '车',
  q: '后',
  k: '王',
};

const PIECE_VALUE: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const FILES = 'abcdefgh';

export interface MoveFacts {
  from: Square;
  to: Square;
  piece: PieceSymbol;
  captured: PieceSymbol | null;
  isCheck: boolean;
  isMate: boolean;
  isCastle: boolean;
  isEnPassant: boolean;
  isPromotion: boolean;
  isForced: boolean;
}

export interface MaterialFacts {
  white: number;
  black: number;
  diff: number;
  text: string;
}

export interface HangingPiece {
  square: Square;
  piece: PieceSymbol;
  color: Color;
}

export interface ThreatFacts {
  checks: string[];
  captures: string[];
  mates: string[];
}

export interface LineFacts {
  openFiles: string[];
  attacks: string[];
  defended: boolean;
  hanging: boolean;
}

export interface EngineFacts {
  beforeText: string | null;
  afterText: string | null;
  bestSan: string | null;
  bestLine: string[];
  replySan: string | null;
  replyTo: string | null;
  replyLine: string[];
  alternatives: Array<{
    san: string;
    scoreText: string;
    gapText: string;
  }>;
  playedIsTop: boolean;
  hasAlternatives: boolean;
  swingText: string | null;
}

export interface PreviousMoveFacts {
  san: string;
  summary: string;
}

export interface CoachFacts {
  san: string;
  ply: number;
  mover: Color;
  moverName: string;
  fen: string;
  beforeFen: string | null;
  move: MoveFacts | null;
  material: MaterialFacts;
  phase: 'opening' | 'middlegame' | 'endgame';
  legalMoves: number;
  inCheck: boolean;
  isForced: boolean;
  threats: ThreatFacts;
  hanging: HangingPiece[];
  line: LineFacts | null;
  engine: EngineFacts | null;
  openingPrinciples: string[];
  previous: PreviousMoveFacts | null;
  history: string[];
  recap: Array<{ ply: number; san: string; text: string }>;
  annotation: string | null;
  question: string | null;
  gameOver: boolean;
  motifs: string[];
}

export interface BuildFactsInput {
  fen: string;
  beforeFen: string | null;
  prevFen: string | null;
  prevSan: string | null;
  san: string;
  ply: number;
  color: Color;
  engine: EngineSnapshot | null;
  engineBefore: EngineSnapshot | null;
  swing: {
    beforeCp: number | null;
    beforeMate: number | null;
    afterCp: number | null;
    afterMate: number | null;
  } | null;
  history: string[];
  opening: string[];
  annotation: string | null;
  recap: Array<{ ply: number; san: string; text: string }>;
  question: string | null;
  gameOver: boolean;
}

function materialOf(fen: string): MaterialFacts {
  let white = 0;
  let black = 0;
  for (const row of new Chess(fen).board()) {
    for (const cell of row) {
      if (!cell) continue;
      const value = PIECE_VALUE[cell.type];
      if (cell.color === 'w') white += value;
      else black += value;
    }
  }

  const diff = white - black;
  return {
    white,
    black,
    diff,
    text: diff === 0
      ? '双方子力相当'
      : diff > 0 ? `白方多 ${diff} 分` : `黑方多 ${Math.abs(diff)} 分`,
  };
}

function phaseOf(fen: string, ply: number): 'opening' | 'middlegame' | 'endgame' {
  if (ply <= 10) return 'opening';
  const material = materialOf(fen);
  const nonPawn = material.white + material.black;
  return nonPawn <= 26 ? 'endgame' : 'middlegame';
}

function hangingPieces(fen: string): HangingPiece[] {
  const game = new Chess(fen);
  const result: HangingPiece[] = [];
  for (const row of game.board()) {
    for (const cell of row) {
      if (!cell || cell.type === 'k') continue;
      const enemy: Color = cell.color === 'w' ? 'b' : 'w';
      if (!game.isAttacked(cell.square, enemy)) continue;
      if (game.isAttacked(cell.square, cell.color)) continue;
      result.push({ square: cell.square, piece: cell.type, color: cell.color });
      if (result.length >= 4) return result;
    }
  }
  return result;
}

function threatsOf(fen: string): ThreatFacts {
  const game = new Chess(fen);
  const moves = game.moves({ verbose: true });
  const mates = moves.filter((move) => move.san.includes('#')).map((move) => move.san);
  const checks = moves
    .filter((move) => move.san.includes('+') || move.san.includes('#'))
    .map((move) => move.san);
  const captures = moves
    .filter((move) => move.flags.includes('c') || move.flags.includes('e'))
    .map((move) => move.san);

  return {
    checks: checks.slice(0, 3),
    captures: captures.slice(0, 3),
    mates: mates.slice(0, 2),
  };
}

function moveFactsOf(beforeFen: string, san: string, fen: string): MoveFacts | null {
  const before = new Chess(beforeFen);
  let move;
  try {
    move = before.move(san);
  } catch {
    return null;
  }

  const after = new Chess(fen);
  return {
    from: move.from,
    to: move.to,
    piece: move.piece,
    captured: move.captured ?? null,
    isCheck: after.isCheck(),
    isMate: after.isCheckmate(),
    isCastle: move.flags.includes('k') || move.flags.includes('q'),
    isEnPassant: move.flags.includes('e'),
    isPromotion: move.flags.includes('p'),
    isForced: after.moves().length === 1,
  };
}

function lineFactsOf(fen: string, move: MoveFacts, color: Color): LineFacts {
  const game = new Chess(fen);
  const attacks: string[] = [];
  const enemy: Color = color === 'w' ? 'b' : 'w';

  for (const row of game.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== enemy) continue;
      if (!game.attackers(cell.square, color).includes(move.to)) continue;
      attacks.push(`${cell.square} 的${PIECE_NAME[cell.type]}`);
      if (attacks.length >= 4) break;
    }
    if (attacks.length >= 4) break;
  }

  const pawns: Record<string, number> = {};
  for (const file of FILES) pawns[file] = 0;
  for (const row of game.board()) {
    for (const cell of row) {
      if (cell?.type === 'p') pawns[cell.square.charAt(0)] = (pawns[cell.square.charAt(0)] ?? 0) + 1;
    }
  }
  const openFiles = FILES
    .split('')
    .filter((file) => (pawns[file] ?? 0) === 0)
    .map((file) => `${file} 线`);

  return {
    openFiles: openFiles.slice(0, 4),
    attacks,
    defended: game.attackers(move.to, color).length > 0,
    hanging: game.isAttacked(move.to, enemy) && game.attackers(move.to, color).length === 0,
  };
}

function scoreForMover(score: Score | null, color: Color): number | null {
  if (!score) return null;
  const white = score.type === 'mate'
    ? (score.value > 0 ? 10000 + score.value : -10000 + score.value)
    : score.value;
  return color === 'w' ? white : -white;
}

function snapshotsToEngineFacts(
  color: Color,
  engine: EngineSnapshot | null,
  engineBefore: EngineSnapshot | null,
  swing: BuildFactsInput['swing'],
  san: string,
): EngineFacts | null {
  if (!engine && !engineBefore) return null;

  const beforeMover = engineBefore
    ? scoreForMover(engineBefore.score, color)
    : null;

  let swingText: string | null = null;
  const beforeScore = engineBefore?.score ?? null;
  const afterScore = engine?.score ?? null;

  if (beforeScore?.type === 'mate' || afterScore?.type === 'mate') {
    const afterMoverMate = afterScore ? scoreForMover(afterScore, color) : null;
    if (afterMoverMate !== null && afterMoverMate > 0) {
      swingText = '这一步之后走棋方有杀棋';
    } else if (afterMoverMate !== null && afterMoverMate < 0) {
      swingText = '这一步之后走棋方被将杀';
    } else {
      swingText = '评分里出现杀棋，具体差距不用兵数表示';
    }
  } else {
    const beforeWhite = beforeScore
      ? scoreForMover(beforeScore, 'w')
      : swing?.beforeCp ?? null;
    const afterWhite = afterScore
      ? scoreForMover(afterScore, 'w')
      : swing?.afterCp ?? null;

    if (beforeWhite !== null && afterWhite !== null) {
      const delta = (afterWhite - beforeWhite) * (color === 'w' ? 1 : -1);
      if (Math.abs(delta) < 20) swingText = '这一步前后基本持平';
      else if (delta > 0) swingText = `这一步让走棋方多赚了约 ${(delta / 100).toFixed(1)} 个兵`;
      else swingText = `这一步让走棋方亏了约 ${(Math.abs(delta) / 100).toFixed(1)} 个兵`;
    }
  }

  const alternatives = (engineBefore?.alternatives ?? []).map((line: EngineLine) => {
    const alt = scoreForMover(line.score, color);
    const gap = beforeMover !== null && alt !== null ? Math.abs(alt - beforeMover) : null;
    return {
      san: line.move.san,
      scoreText: line.score?.text ?? '—',
      gapText: gap === null ? '' : `比首选差约 ${(gap / 100).toFixed(2)} 个兵`,
    };
  });

  return {
    beforeText: engineBefore?.score?.text ?? null,
    afterText: engine?.score?.text ?? null,
    bestSan: engineBefore?.best?.san ?? null,
    bestLine: engineBefore?.pvSan?.slice(0, 4) ?? [],
    replySan: engine?.best?.san ?? null,
    replyTo: engine?.best?.to ?? null,
    replyLine: engine?.pvSan?.slice(0, 4) ?? [],
    alternatives,
    playedIsTop: engineBefore?.best?.san === san,
    hasAlternatives: alternatives.length > 0,
    swingText,
  };
}

function previousMoveOf(
  prevFen: string | null,
  prevSan: string | null,
): PreviousMoveFacts | null {
  if (!prevFen || !prevSan) return null;

  try {
    const game = new Chess(prevFen);
    const move = game.move(prevSan);
    const parts = [
      `${move.piece === 'p' ? '兵' : PIECE_NAME[move.piece]} ${move.from}→${move.to}`,
    ];
    if (move.captured) parts.push(`吃掉了${PIECE_NAME[move.captured]}`);
    if (game.isCheck()) parts.push('将军');
    return {
      san: prevSan,
      summary: parts.join('，'),
    };
  } catch {
    return null;
  }
}

function openingPrinciples(
  fen: string,
  color: Color,
  move: MoveFacts | null,
  ply: number,
  phase: CoachFacts['phase'],
): string[] {
  if (phase !== 'opening') return [];

  const game = new Chess(fen);
  const own = color;
  const enemy: Color = own === 'w' ? 'b' : 'w';
  const principles: string[] = [];

  if (move?.piece === 'q' && ply <= 8) principles.push('后出得太早，容易被追着打');
  if (move?.isCastle) principles.push('先易位，王更安全');

  const kingSquare = own === 'w' ? 'g1' : 'g8';
  const castled = game.get(kingSquare as Square)?.type === 'k'
    || game.get((own === 'w' ? 'c1' : 'c8') as Square)?.type === 'k';
  if (!castled && ply >= 8) principles.push('王还没有易位');

  const backRank = own === 'w' ? 1 : 8;
  let developed = 0;
  for (const row of game.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== own) continue;
      if ((cell.type === 'n' || cell.type === 'b') && Number(cell.square.charAt(1)) !== backRank) {
        developed++;
      }
    }
  }
  if (developed < 2 && ply >= 6) principles.push('轻子还没出来');

  let centerPawns = 0;
  for (const square of ['d4', 'e4', 'd5', 'e5'] as Square[]) {
    const cell = game.get(square);
    if (cell?.type === 'p' && cell.color === own) centerPawns++;
  }
  if (centerPawns === 0) principles.push('中心还没有兵');

  const enemyKing = enemy === 'w' ? 'e1' : 'e8';
  if (ply >= 8 && game.get(enemyKing as Square)?.type === 'k') {
    principles.push('对方的王还留在中路');
  }

  return principles.slice(0, 4);
}

function buildMotifs(
  move: MoveFacts | null,
  threats: ThreatFacts,
  line: LineFacts | null,
  engine: EngineFacts | null,
  phase: CoachFacts['phase'],
): string[] {
  const motifs: string[] = [];
  if (!move) return motifs;
  if (move.isMate) motifs.push('将杀');
  else if (move.isCheck) motifs.push('将军');
  if (move.captured) motifs.push('吃子');
  if (move.isCastle) motifs.push('易位');
  if (move.isPromotion) motifs.push('升变');
  if (move.isEnPassant) motifs.push('吃过路兵');
  if (move.isForced) motifs.push('被迫着法');
  if (engine?.playedIsTop) motifs.push('引擎首选');
  if (line?.hanging) motifs.push('留下悬子');
  if (threats.mates.length > 0) motifs.push('对方有杀棋威胁');
  if (phase === 'opening' && move.piece === 'q' && move.isForced === false) motifs.push('过早出后');
  return motifs.slice(0, 6);
}

export function buildFacts(input: BuildFactsInput): CoachFacts {
  const game = new Chess(input.fen);
  const move = input.beforeFen
    ? moveFactsOf(input.beforeFen, input.san, input.fen)
    : null;
  const phase = phaseOf(input.fen, input.ply);
  const threats = threatsOf(input.fen);
  const hanging = hangingPieces(input.fen);
  const line = move ? lineFactsOf(input.fen, move, input.color) : null;
  const engine = snapshotsToEngineFacts(
    input.color,
    input.engine,
    input.engineBefore,
    input.swing,
    input.san,
  );
  const previous = previousMoveOf(input.prevFen, input.prevSan);
  const motifs = buildMotifs(move, threats, line, engine, phase);
  const mate = terminalScore(input.fen);

  return {
    san: input.san,
    ply: input.ply,
    mover: input.color,
    moverName: input.color === 'w' ? '白方' : '黑方',
    fen: input.fen,
    beforeFen: input.beforeFen,
    move,
    material: materialOf(input.fen),
    phase,
    legalMoves: game.moves().length,
    inCheck: game.isCheck(),
    isForced: Boolean(mate) || game.moves().length === 1,
    threats,
    hanging,
    line,
    engine,
    openingPrinciples: openingPrinciples(input.fen, input.color, move, input.ply, phase),
    previous,
    history: input.history,
    recap: input.recap,
    annotation: input.annotation,
    question: input.question,
    gameOver: input.gameOver || Boolean(mate),
    motifs,
  };
}
