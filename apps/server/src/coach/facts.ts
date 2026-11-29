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

/** 一条带局面的变化线着法。mover 是走这一手的一方，避免模型把白/黑说反。 */
export interface TrailMove {
  san: string;
  from: Square;
  to: Square;
  piece: PieceSymbol;
  mover: Color;
  fen: string;
}

export interface ExchangeFacts {
  isRecapture: boolean;
  previousSan: string;
  square: Square;
  mover: Color;
  capturedBefore: PieceSymbol;
  capturedNow: PieceSymbol;
  netMaterialForMover: number;
  text: string;
}

/**
 * 没人保护的子：对方吃掉它之后，自己这一方**没有合法着法**吃回来。
 * ⚠️ 不能用"这一格有没有自己人盯着"来判断 —— 那一格站着的是自己的子，
 *    吃自己的子永远不合法，会把每个子都误报成没人保护。
 */
export interface LoosePiece {
  square: Square;
  piece: PieceSymbol;
  color: Color;
  attackerFrom: Square;
  attackerPiece: PieceSymbol;
}

export interface ThreatMate {
  san: string;
  from: Square;
  to: Square;
  piece: PieceSymbol;
}

export interface ThreatWin {
  san: string;
  from: Square;
  to: Square;
  piece: PieceSymbol;
  captured: PieceSymbol;
  gain: number;
}

/**
 * 轮走方一步就能得手的东西。
 * 只报"确定"的：一步将杀，以及吃了对方吃不回来、而且换到的不比送出去的便宜（白吃）。
 * 普通吃子、单纯将军都不算威胁 —— 被对方守着的子吃上去是送子。
 */
export interface ThreatFacts {
  mates: ThreatMate[];
  wins: ThreatWin[];
}

export interface LineFacts {
  openFiles: string[];
  movedPieceAttacks: string[];
  movedPieceProtects: string[];
  hanging: boolean;
}

export type ChoiceKind = 'equal' | 'slight' | 'clear' | 'only' | 'mate' | 'unknown';
export type PlayedVerdict = 'best' | 'fine' | 'inaccuracy' | 'mistake' | 'blunder' | 'unknown';
/** 评分差的意思：大优下的小波动是噪声，不能写成“亏了”。 */
export type SwingMeaning = 'flat' | 'noise' | 'gain' | 'loss';

export interface ChoiceFacts {
  kind: ChoiceKind;
  gapCp: number | null;
  /** 次选着法名（用于“领先次选 Qa4 很多”这类 v1 口径的结论）。 */
  secondSan: string | null;
  note: string;
}

export interface ConflictFacts {
  kind: 'material-vs-engine';
  text: string;
}

export type FollowUpMove = TrailMove;

export interface FollowUpCapture {
  san: string;
  from: Square;
  to: Square;
  captured: PieceSymbol;
  recaptureBy: Square[];
}

/**
 * 顺着引擎变化线重放出来的后续发展。
 * 第 [1] 手是走完实际着法之后对方现在真的能走的一手；
 * [2] 以后都是假想线，且 [2] 是引擎选的应手，不是唯一应手。
 */
export interface FollowUpFacts {
  trail: FollowUpMove[];
  replyCount: number;
  onlyReply: string | null;
  afterSecondThreats: ThreatFacts | null;
  afterSecondCaptures: FollowUpCapture[];
}

/** 引擎推荐的那一手在干什么：是不是直接得手、挡掉了什么、救回了谁。 */
export interface EngineEffectFacts {
  san: string;
  from: Square;
  to: Square;
  piece: PieceSymbol;
  selfIsMate: boolean;
  selfIsWin: boolean;
  stoppedMates: ThreatMate[];
  stoppedWins: ThreatWin[];
  leftMates: ThreatMate[];
  leftWins: ThreatWin[];
  looseFixed: LoosePiece[];
  looseLeft: LoosePiece[];
  /** 走完引擎这一手之后，这个子还能吃到谁（含能不能被吃回）。 */
  attackTargets: Array<{
    san: string;
    from: Square;
    to: Square;
    captured: PieceSymbol;
    recaptureBy: Square[];
  }>;
  /** 同时盯上两个以上、且都吃不回来的目标。 */
  doubleAttack: boolean;
}

export interface ProtectionPiece {
  square: Square;
  piece: PieceSymbol;
}

export interface ProtectionChange {
  square: Square;
  piece: PieceSymbol;
  attackedBy: ProtectionPiece[];
  defBefore: ProtectionPiece[];
  defNow: ProtectionPiece[];
  /** 带来这次变化的是谁：补保护=走到的子；失去保护=走开的子；多一个保护者=让开后够得着的子。 */
  by: ProtectionPiece[];
  wasBlocked: boolean;
}

export interface ProtectionFacts {
  gained: ProtectionChange[];
  lost: ProtectionChange[];
  opened: ProtectionChange[];
}

/** 实际着法 vs 另一条候选：另一条路补上、而实际没补的保护。 */
export interface ContrastProtectionFacts {
  san: string;
  missed: ProtectionChange[];
  /** best=实际就是首选；tradeoff=两条路差不多，只是取舍；worse=实际确实差一些。 */
  kind: 'best' | 'tradeoff' | 'worse';
  gapCp: number | null;
}

export interface EngineFacts {
  beforeText: string | null;
  afterText: string | null;
  bestSan: string | null;
  bestLine: string[];
  bestTrail: TrailMove[];
  replySan: string | null;
  replyTo: string | null;
  replyLine: string[];
  replyTrail: TrailMove[];
  alternatives: Array<{
    san: string;
    scoreText: string;
    gapText: string;
    trail: TrailMove[];
  }>;
  afterAlternatives: Array<{
    san: string;
    scoreText: string;
    gapText: string;
    trail: TrailMove[];
  }>;
  playedIsTop: boolean;
  /** 实际着法在引擎候选里的排位（1=首选）；不在候选里时为 null。 */
  playedRank: number | null;
  hasAlternatives: boolean;
  swingMeaning: SwingMeaning | null;
  swingText: string | null;
}

export interface PreviousMoveFacts {
  san: string;
  mover: Color;
  from: Square;
  to: Square;
  piece: PieceSymbol;
  captured: PieceSymbol | null;
  capturedColor: Color | null;
  summary: string;
}

export interface PieceMapAttack {
  square: Square;
  san: string;
  piece: PieceSymbol;
  value: number;
}

export interface PieceMapDefend {
  square: Square;
  piece: PieceSymbol;
}

export interface PieceMapBlockedCapture {
  square: Square;
  piece: PieceSymbol;
  value: number;
  byKing: boolean;
  guards: ProtectionPiece[];
  becauseCheck: boolean;
}

export interface PieceMapControl {
  square: Square;
  san: string;
}

/**
 * 「这一步动过的子能去哪」—— 吃谁、护谁、吃不了谁及原因、还能落到哪些空格。
 * 只列规则算得出的事实，防止模型把“看着够得着”写成“能吃到”。
 */
export interface PieceMapFacts {
  square: Square;
  piece: PieceSymbol;
  color: Color;
  attacks: PieceMapAttack[];
  defends: PieceMapDefend[];
  controls: PieceMapControl[];
  blockedCaptures: PieceMapBlockedCapture[];
  attacksTotal: number;
  defendsTotal: number;
  controlsTotal: number;
}

/** 钉住 / 穿刺：远程子顺着一条线盯着某个子，后面紧挨着另一个子或王。 */
export interface LineTacticFacts {
  square: Square;
  piece: PieceSymbol;
  color: Color;
  value: number;
  attacker: Square;
  attackerPiece: PieceSymbol;
  behind: Square;
  behindPiece: PieceSymbol;
  behindValue: number;
  toKing: boolean;
}

/** 将杀局面下按规则复算出的三句话：没有合法着法、王的出路、谁在将军。 */
export interface MateReasonFacts {
  mated: Color;
  winner: Color;
  kingSquare: Square | null;
  checkers: Square[];
  checkersText: string;
  kingFlightCount: number;
  checkerGuarded: boolean;
  guardsText: string;
  checkerIsKnight: boolean;
}

export interface CoachFacts {
  san: string;
  ply: number;
  mover: Color;
  moverName: string;
  fen: string;
  beforeFen: string | null;
  prevFen: string | null;
  move: MoveFacts | null;
  exchange: ExchangeFacts | null;
  material: MaterialFacts;
  phase: 'opening' | 'middlegame' | 'endgame';
  legalMoves: number;
  inCheck: boolean;
  isForced: boolean;
  threats: ThreatFacts;
  loose: { white: LoosePiece[]; black: LoosePiece[] };
  line: LineFacts | null;
  engine: EngineFacts | null;
  followUp: FollowUpFacts | null;
  engineEffect: EngineEffectFacts | null;
  pieceMap: PieceMapFacts | null;
  lineTactics: LineTacticFacts[];
  mateReason: MateReasonFacts | null;
  protection: ProtectionFacts | null;
  contrast: ContrastProtectionFacts | null;
  choice: ChoiceFacts | null;
  conflict: ConflictFacts | null;
  playedVerdict: PlayedVerdict;
  shouldNotCriticize: boolean;
  moverBeforeCp: number | null;
  moverAfterCp: number | null;
  swingForMover: number | null;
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

/**
 * 某一方现在没人保护的子 —— "对方吃掉它之后，我还能不能吃回来"。
 * 判据全部来自规则：先把对方最便宜的那一手真的走出来，再看自己有没有合法吃回。
 */
function loosePiecesOf(fen: string, color: Color, max = 4): LoosePiece[] {
  const foe: Color = color === 'w' ? 'b' : 'w';
  const caps = movesForColor(fen, foe).filter((move) => move.captured);
  if (caps.length === 0) return [];

  const cheapest = new Map<Square, (typeof caps)[number]>();
  for (const cap of caps) {
    const prev = cheapest.get(cap.to);
    if (!prev || PIECE_VALUE[cap.piece] < PIECE_VALUE[prev.piece]) cheapest.set(cap.to, cap);
  }

  const result: LoosePiece[] = [];
  for (const [to, cap] of cheapest) {
    const victim = new Chess(fen).get(to);
    if (!victim || victim.type === 'k') continue;

    const probe = new Chess(turnFor(fen, foe));
    probe.move({ from: cap.from, to: cap.to, promotion: cap.promotion });
    if (probe.moves({ verbose: true }).some((reply) => reply.to === to)) continue;

    result.push({
      square: to,
      piece: victim.type,
      color: victim.color,
      attackerFrom: cap.from,
      attackerPiece: cap.piece,
    });
  }

  return result
    .sort((a, b) => PIECE_VALUE[b.piece] - PIECE_VALUE[a.piece])
    .slice(0, max);
}

/**
 * 轮走方一步就能得手的东西：一步将杀 / 白吃。
 * 白吃 = 吃掉之后对方没有合法着法吃回这一格，而且换到的不比送出去的便宜。
 * 普通吃子和单纯将军都不算 —— 被守着的子吃上去是送子。
 */
function immediateThreatsOf(fen: string): ThreatFacts {
  const game = new Chess(fen);
  const mates: ThreatMate[] = [];
  const wins: ThreatWin[] = [];

  for (const move of game.moves({ verbose: true })) {
    game.move({ from: move.from, to: move.to, promotion: move.promotion });
    try {
      if (game.isCheckmate()) {
        mates.push({ san: move.san, from: move.from, to: move.to, piece: move.piece });
      } else if (move.captured) {
        const gain = PIECE_VALUE[move.captured] - PIECE_VALUE[move.piece];
        const canRecapture = game.moves({ verbose: true }).some((reply) => reply.to === move.to);
        if (gain >= 0 && !canRecapture) {
          wins.push({
            san: move.san,
            from: move.from,
            to: move.to,
            piece: move.piece,
            captured: move.captured,
            gain,
          });
        }
      }
    } finally {
      game.undo();
    }
  }

  wins.sort((a, b) => b.gain - a.gain);
  return { mates: mates.slice(0, 2), wins: wins.slice(0, 3) };
}

/**
 * 轮走方现在吃得到什么，以及对方能不能吃回这一格。
 * 比 immediateThreatsOf 的“白吃”宽一档：只报事实、不判断划不划算，
 * 用来讲“两步走完之后他接着能干什么”。
 */
function captureMenuOf(fen: string, max = 2): FollowUpCapture[] {
  const game = new Chess(fen);
  const found: Array<FollowUpCapture & { attackerValue: number; value: number }> = [];

  for (const move of game.moves({ verbose: true })) {
    if (!move.captured) continue;
    game.move({ from: move.from, to: move.to, promotion: move.promotion });
    const recaptureBy = [...new Set(
      game.moves({ verbose: true })
        .filter((reply) => reply.to === move.to)
        .map((reply) => reply.from),
    )].slice(0, 3);
    found.push({
      san: move.san,
      from: move.from,
      to: move.to,
      captured: move.captured,
      recaptureBy,
      attackerValue: PIECE_VALUE[move.piece],
      value: PIECE_VALUE[move.captured],
    });
    game.undo();
  }

  // 同一个落点只留一条（吃的是同一个子，就写最便宜的那种吃法）。
  const best = new Map<Square, (typeof found)[number]>();
  for (const capture of found) {
    const prev = best.get(capture.to);
    if (!prev || capture.attackerValue < prev.attackerValue) best.set(capture.to, capture);
  }

  return [...best.values()]
    .sort((a, b) => b.value - a.value)
    .slice(0, max)
    .map(({ san, from, to, captured, recaptureBy }) => ({ san, from, to, captured, recaptureBy }));
}

/**
 * 顺着引擎变化线重放两步（外加两步之后的得手机会）。
 *
 * ⚠️ 第 [1] 手是走完实际着法之后对方现在真的能走的一手；
 *    第 [2] 手是引擎选的应手，不是唯一应手 —— 渲染时必须写清楚。
 */
function trailOf(fen: string | null, pvSan: readonly string[], max = 4): TrailMove[] {
  if (!fen || pvSan.length === 0) return [];
  const game = new Chess(fen);
  const trail: TrailMove[] = [];

  for (const san of pvSan.slice(0, max)) {
    const mover = game.turn();
    let played;
    try {
      played = game.move(san);
    } catch {
      break;
    }
    if (!played) break;
    trail.push({
      san: played.san,
      from: played.from,
      to: played.to,
      piece: played.piece,
      mover,
      fen: game.fen(),
    });
  }

  return trail;
}

/** 某个子走完之后还能吃到谁，以及对方能不能吃回。 */
function capturesFrom(
  fen: string,
  color: Color,
  from: Square,
  max = 4,
): EngineEffectFacts['attackTargets'] {
  const found: EngineEffectFacts['attackTargets'] = [];

  for (const move of movesForColor(fen, color)) {
    if (move.from !== from || !move.captured) continue;
    const probe = new Chess(turnFor(fen, color));
    try {
      probe.move({ from: move.from, to: move.to, promotion: move.promotion });
    } catch {
      continue;
    }
    const recaptureBy = [...new Set(
      probe.moves({ verbose: true })
        .filter((reply) => reply.to === move.to)
        .map((reply) => reply.from),
    )].slice(0, 3) as Square[];
    found.push({
      san: move.san,
      from: move.from,
      to: move.to,
      captured: move.captured,
      recaptureBy,
    });
  }

  return found
    .sort((a, b) => PIECE_VALUE[b.captured] - PIECE_VALUE[a.captured])
    .slice(0, max);
}

function isFreeCapture(fen: string, color: Color, from: Square, to: Square): boolean {
  const capture = movesForColor(fen, color)
    .find((move) => move.from === from && move.to === to && move.captured);
  if (!capture) return false;

  const probe = new Chess(turnFor(fen, color));
  try {
    probe.move({ from: capture.from, to: capture.to, promotion: capture.promotion });
  } catch {
    return false;
  }
  return !probe.moves({ verbose: true }).some((reply) => reply.to === to);
}

function followUpOf(fen: string | null, pvSan: string[]): FollowUpFacts | null {
  if (!fen || pvSan.length === 0) return null;

  let game: Chess;
  try {
    game = new Chess(fen);
  } catch {
    return null;
  }

  const trail: FollowUpMove[] = [];
  let replyCount = 0;
  let onlyReply: string | null = null;

  for (const san of pvSan.slice(0, 4)) {
    const mover = game.turn();
    let played;
    try {
      played = game.move(san);
    } catch {
      break;
    }
    if (!played) break;

    trail.push({
      san: played.san,
      from: played.from,
      to: played.to,
      piece: played.piece,
      mover,
      fen: game.fen(),
    });

    // 走完第 1 手，数一数对方这时一共有几个合法着法（=1 才是“只能这么应”）。
    if (trail.length === 1) {
      const replies = game.moves({ verbose: true });
      replyCount = replies.length;
      onlyReply = replies.length === 1 ? replies[0]?.san ?? null : null;
    }
    if (game.isCheckmate()) break;
  }

  if (trail.length === 0) return null;

  const second = trail[1]?.fen ?? null;
  const afterSecondThreats = second ? immediateThreatsOf(second) : null;
  const hasThreat = Boolean(
    afterSecondThreats
      && (afterSecondThreats.mates.length > 0 || afterSecondThreats.wins.length > 0),
  );

  return {
    trail,
    replyCount,
    onlyReply,
    afterSecondThreats,
    afterSecondCaptures: second && !hasThreat ? captureMenuOf(second, 2) : [],
  };
}

/** 这一格上够得着它的自己人（几何口径，含王，不判“吃了能不能吃回”）。 */
function guardsOf(game: Chess, square: Square, color: Color): ProtectionPiece[] {
  return game.attackers(square, color)
    .filter((from) => from !== square)
    .map((from) => ({
      square: from,
      piece: game.get(from)?.type ?? 'p',
    }));
}

/** a 到 b 中间第一个有子的格子；不在一条直线上时返回 null。 */
function blockerBetween(game: Chess, a: Square, b: Square): Square | null {
  const files = 'abcdefgh';
  const df = files.indexOf(b.charAt(0)) - files.indexOf(a.charAt(0));
  const dr = Number(b.charAt(1)) - Number(a.charAt(1));
  if (!df && !dr) return null;
  if (df && dr && Math.abs(df) !== Math.abs(dr)) return null;

  const sf = Math.sign(df);
  const sr = Math.sign(dr);
  let file = files.indexOf(a.charAt(0)) + sf;
  let rank = Number(a.charAt(1)) + sr;
  while (file >= 0 && file < 8 && rank >= 1 && rank <= 8) {
    const square = `${files.charAt(file)}${rank}` as Square;
    if (square === b) return null;
    if (game.get(square)) return square;
    file += sf;
    rank += sr;
  }
  return null;
}

/**
 * 这一步改变了谁的保护 —— “意图”的前后对比。
 * ⚠️ “守着”是几何口径（走子范围够得着），不是“对方吃了就能立刻吃回”。
 * ⚠️ 王不会被吃，所以王永远不作为被保护对象；王可以作为保护者。
 */
function protectionDeltaOf(
  beforeFen: string | null,
  fen: string,
  color: Color,
  from: Square,
  to: Square,
  max = 3,
): ProtectionFacts {
  const empty: ProtectionFacts = { gained: [], lost: [], opened: [] };
  if (!beforeFen) return empty;

  let was: Chess;
  let now: Chess;
  try {
    was = new Chess(beforeFen);
    now = new Chess(fen);
  } catch {
    return empty;
  }
  const foe: Color = color === 'w' ? 'b' : 'w';
  const gained: ProtectionChange[] = [];
  const lost: ProtectionChange[] = [];
  const opened: ProtectionChange[] = [];

  for (const row of now.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== color || cell.type === 'k') continue;
      const square = cell.square;
      // 走到的那一格不参与：上面的子前后不是同一个角色。
      if (square === to) continue;

      const defBefore = guardsOf(was, square, color);
      const defNow = guardsOf(now, square, color);
      const atkBefore = was.attackers(square, foe).length;
      const atkNow = now.attackers(square, foe).length;
      // 只报正被对方盯着的子，不然“多了一个人守”这种废话也会列进来。
      if (!atkBefore && !atkNow) continue;

      const wasSquares = defBefore.map((item) => item.square);
      const nowSquares = defNow.map((item) => item.square);
      const moverPiece = now.get(to);
      const leftPiece = was.get(from);
      const base: Omit<ProtectionChange, 'by' | 'wasBlocked'> = {
        square,
        piece: cell.type,
        defBefore,
        defNow,
        attackedBy: atkNow ? guardsOf(now, square, foe) : guardsOf(was, square, foe),
      };
      const mover: ProtectionPiece = { square: to, piece: moverPiece?.type ?? cell.type };
      const left: ProtectionPiece = { square: from, piece: leftPiece?.type ?? cell.type };

      // 之前守得不够，这一步补上了（新保护者是走到的那个子）。
      const thinBefore = defBefore.length <= Math.max(1, atkBefore - 1);
      if (thinBefore && nowSquares.includes(to) && !wasSquares.includes(from)) {
        gained.push({ ...base, by: [mover], wasBlocked: false });
      }

      // 走完之后真的守不住了（走开的就是原来的保护者）。
      const thinNow = defNow.length < atkNow;
      if (thinNow && wasSquares.includes(from) && !nowSquares.includes(to)) {
        lost.push({ ...base, by: [left], wasBlocked: false });
      }

      // 让开之后，别的子才够得着这一格。
      const joinedOthers = nowSquares.filter((squareNow) => squareNow !== to && !wasSquares.includes(squareNow));
      if (thinBefore && joinedOthers.length > 0) {
        opened.push({
          ...base,
          by: joinedOthers.map((squareNow) => ({
            square: squareNow,
            piece: now.get(squareNow)?.type ?? cell.type,
          })),
          wasBlocked: joinedOthers.some((squareNow) => blockerBetween(was, squareNow, square) === from),
        });
      }
    }
  }

  const byValue = (a: ProtectionChange, b: ProtectionChange) => PIECE_VALUE[b.piece] - PIECE_VALUE[a.piece];
  const picked = {
    gained: gained.sort(byValue).slice(0, max),
    lost: lost.sort(byValue).slice(0, max),
    opened: opened.sort(byValue).slice(0, max),
  };
  if (picked.gained.length === 0 && picked.lost.length === 0 && picked.opened.length === 0) {
    return empty;
  }
  return picked;
}

/** 轮走方的对方“现在一步能得手什么”（翻面问）。 */
function foeThreatsOf(fen: string): ThreatFacts {
  const turn = new Chess(fen).turn();
  return immediateThreatsOf(turnFor(fen, turn === 'w' ? 'b' : 'w'));
}

/**
 * 引擎推荐的这一手在干什么：是不是直接得手、挡掉了对方什么、救回了自己谁。
 * 全部是重放 + 复算，没有搜索。
 */
function engineEffectOf(
  fen: string,
  san: string | null,
  ownThreats: ThreatFacts,
): EngineEffectFacts | null {
  if (!san) return null;

  const game = new Chess(fen);
  const side = game.turn();
  let played;
  try {
    played = game.move(san);
  } catch {
    return null;
  }
  if (!played) return null;

  const afterFen = game.fen();
  const foeBefore = foeThreatsOf(fen);
  const foeAfter = immediateThreatsOf(afterFen);
  const looseBefore = loosePiecesOf(fen, side);
  const looseAfter = loosePiecesOf(afterFen, side);
  const hasTo = (list: Array<{ to: Square }>, to: Square) => list.some((item) => item.to === to);
  const attackTargets = capturesFrom(afterFen, side, played.to);
  const freeTargets = attackTargets.filter((target) => target.recaptureBy.length === 0);

  return {
    san: played.san,
    from: played.from,
    to: played.to,
    piece: played.piece,
    selfIsMate: game.isCheckmate(),
    selfIsWin: ownThreats.wins.some((win) => win.to === played.to)
      || isFreeCapture(fen, side, played.from, played.to),
    stoppedMates: foeBefore.mates.filter((mate) => !hasTo(foeAfter.mates, mate.to)),
    stoppedWins: foeBefore.wins.filter((win) => !hasTo(foeAfter.wins, win.to)),
    leftMates: foeAfter.mates,
    leftWins: foeAfter.wins,
    looseFixed: looseBefore.filter((before) => !looseAfter.some((after) => after.square === before.square)),
    looseLeft: looseAfter,
    attackTargets,
    doubleAttack: freeTargets.filter((target) => PIECE_VALUE[target.captured] >= 3).length >= 2,
  };
}

/** 实际着法 vs 另一条候选：另一条路补上、而实际没补的保护。 */
function contrastProtectionOf(
  engineBefore: EngineSnapshot | null,
  beforeFen: string | null,
  color: Color,
  actualSan: string,
  actual: ProtectionFacts | null,
  kind: ContrastProtectionFacts['kind'],
  gapCp: number | null,
): ContrastProtectionFacts | null {
  if (!engineBefore || !beforeFen) return null;

  const alternative = engineBefore.alternatives.find((line) => line.move.san !== actualSan);
  if (!alternative) return null;

  const game = new Chess(beforeFen);
  let played;
  try {
    played = game.move(alternative.move.san);
  } catch {
    return null;
  }
  if (!played) return null;

  const delta = protectionDeltaOf(beforeFen, game.fen(), color, played.from, played.to);
  const covered = new Set(
    [...(actual?.gained ?? []), ...(actual?.opened ?? [])].map((change) => change.square),
  );
  const missed = [...delta.gained, ...delta.opened]
    .filter((change) => !covered.has(change.square))
    .slice(0, 3);

  if (missed.length === 0) return null;

  return {
    san: alternative.move.san,
    missed,
    kind,
    gapCp,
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

function sideName(color: Color): '白方' | '黑方' {
  return color === 'w' ? '白方' : '黑方';
}

/** 比较着法名时忽略常见装饰（+ / # / ! / ?，以及 0-0 与 O-O 的写法差异）。 */
function normSan(san: string): string {
  return san.replace(/[!?]/g, '').replace(/[+#]/g, '').replace(/0/g, 'O').trim();
}

function pieceWithColor(square: string, type: PieceSymbol, color: Color): string {
  return `${square} 的${color === 'w' ? '白' : '黑'}${PIECE_NAME[type]}`;
}

function turnFor(fen: string, color: Color): string {
  const parts = fen.trim().split(/\s+/);
  parts[1] = color;
  return parts.join(' ');
}

function movesForColor(fen: string, color: Color) {
  return new Chess(turnFor(fen, color)).moves({ verbose: true });
}

function lineFactsOf(fen: string, move: MoveFacts, color: Color): LineFacts {
  const game = new Chess(fen);
  const enemy: Color = color === 'w' ? 'b' : 'w';
  const moved = pieceWithColor(move.to, move.piece, color);

  // 动过的子现在能吃到谁：用合法着法，被牵住的子不会被算进来。
  const movedPieceAttacks = movesForColor(fen, color)
    .filter((item) => item.from === move.to && item.captured)
    .slice(0, 4)
    .map((item) => `${moved} 能吃到 ${pieceWithColor(item.to, item.captured!, enemy)}（${item.san}）`);

  // 它护着谁：只报对方真的吃得着、而且它能把那一格吃回来的子。
  // ⚠️ 王不能被吃，所以"谁保护王"这类事实根本不存在 —— 不生成、也不许说。
  const foeCaps = new Chess(turnFor(fen, enemy))
    .moves({ verbose: true })
    .filter((item) => item.captured);
  const capturable = new Map<Square, (typeof foeCaps)[number]>();
  for (const cap of foeCaps) {
    const prev = capturable.get(cap.to);
    if (!prev || PIECE_VALUE[cap.piece] < PIECE_VALUE[prev.piece]) capturable.set(cap.to, cap);
  }

  const movedPieceProtects: string[] = [];
  for (const [square, cap] of capturable) {
    if (square === move.to) continue;
    const victim = game.get(square);
    if (!victim || victim.color !== color || victim.type === 'k') continue;
    if (!game.attackers(square, color).includes(move.to)) continue;

    const probe = new Chess(turnFor(fen, enemy));
    probe.move({ from: cap.from, to: cap.to, promotion: cap.promotion });
    const canRecapture = probe.moves({ verbose: true })
      .some((reply) => reply.from === move.to && reply.to === square);
    if (!canRecapture) continue;

    movedPieceProtects.push(`${moved} 护着 ${pieceWithColor(square, victim.type, color)}（对方吃它时能吃回来）`);
    if (movedPieceProtects.length >= 3) break;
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
    movedPieceAttacks,
    movedPieceProtects,
    hanging: loosePiecesOf(fen, color).some((piece) => piece.square === move.to),
  };
}

/** 对方真的吃得进 fromSquare 这一格吗：必须真的走一步，再看自己能不能吃回来。 */
function canRecaptureAt(
  game: Chess,
  fen: string,
  fromSquare: Square,
  targetSquare: Square,
): boolean {
  const mine = game.get(fromSquare);
  const victim = game.get(targetSquare);
  if (!mine || !victim || victim.type === 'k') return false;

  const foe: Color = mine.color === 'w' ? 'b' : 'w';
  let caps;
  try {
    caps = new Chess(turnFor(fen, foe))
      .moves({ verbose: true })
      .filter((move) => move.captured && move.to === targetSquare);
  } catch {
    return false;
  }
  if (caps.length === 0) return false;

  for (const cap of caps) {
    try {
      const probe = new Chess(turnFor(fen, foe));
      probe.move({ from: cap.from, to: cap.to, promotion: cap.promotion });
      if (!probe.moves({ verbose: true })
        .some((move) => move.from === fromSquare && move.to === targetSquare)) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
}

/**
 * 从 from 朝 to 的方向再往前，返回第一个有子的格子。
 * 只处理同一横线 / 竖线 / 斜线；马那种 L 形返回 null。
 */
function firstPieceBeyond(game: Chess, from: Square, to: Square): Square | null {
  const df = FILES.indexOf(to.charAt(0)) - FILES.indexOf(from.charAt(0));
  const dr = Number(to.charAt(1)) - Number(from.charAt(1));
  if (!df && !dr) return null;
  if (df && dr && Math.abs(df) !== Math.abs(dr)) return null;

  const sf = Math.sign(df);
  const sr = Math.sign(dr);
  let file = FILES.indexOf(to.charAt(0)) + sf;
  let rank = Number(to.charAt(1)) + sr;
  while (file >= 0 && file < 8 && rank >= 1 && rank <= 8) {
    const square = `${FILES[file]}${rank}` as Square;
    if (game.get(square)) return square;
    file += sf;
    rank += sr;
  }
  return null;
}

/**
 * 这一步动过的子能去哪：吃谁、护谁、吃不了谁及原因、还能落到哪些空格。
 * 与 v1 的 pieceMap 同口径；护谁只报“对方真的吃得着、而且吃得回来”的子。
 */
export function pieceMapOf(fen: string, square: Square): PieceMapFacts | null {
  let game: Chess;
  try {
    game = new Chess(fen);
  } catch {
    return null;
  }

  const piece = game.get(square);
  if (!piece) return null;

  const legalMoves = movesForColor(fen, piece.color).filter((move) => move.from === square);
  const attacks: PieceMapAttack[] = [];
  const controls: PieceMapControl[] = [];

  for (const move of legalMoves) {
    // 吃过路兵时目标格是空的，必须用 move.captured 判断，否则会被误写成“空格”。
    if (move.captured) {
      attacks.push({
        square: move.to,
        san: move.san,
        piece: move.captured,
        value: PIECE_VALUE[move.captured],
      });
      continue;
    }
    const target = game.get(move.to);
    if (!target) {
      controls.push({ square: move.to, san: move.san });
      continue;
    }
    if (target.color !== piece.color) {
      attacks.push({
        square: move.to,
        san: move.san,
        piece: target.type,
        value: PIECE_VALUE[target.type],
      });
    }
  }
  attacks.sort((a, b) => b.value - a.value);

  const defends: PieceMapDefend[] = [];
  for (const row of game.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== piece.color || cell.square === square || cell.type === 'k') continue;
      if (!game.attackers(cell.square, piece.color).includes(square)) continue;
      if (!canRecaptureAt(game, fen, square, cell.square)) continue;
      defends.push({ square: cell.square, piece: cell.type });
    }
  }

  const legalTargets = new Set(legalMoves.map((move) => move.to));
  const foe: Color = piece.color === 'w' ? 'b' : 'w';
  let sideInCheck = false;
  try {
    sideInCheck = new Chess(turnFor(fen, piece.color)).isCheck();
  } catch {
    // 构造不出来就当作没被将军。
  }

  const blockedCaptures: PieceMapBlockedCapture[] = [];
  for (const row of game.board()) {
    for (const cell of row) {
      if (!cell || cell.color === piece.color || cell.type === 'k') continue;
      if (legalTargets.has(cell.square)) continue;
      if (!game.attackers(cell.square, piece.color).includes(square)) continue;
      blockedCaptures.push({
        square: cell.square,
        piece: cell.type,
        value: PIECE_VALUE[cell.type],
        byKing: piece.type === 'k',
        guards: guardsOf(game, cell.square, foe),
        becauseCheck: piece.type !== 'k' && sideInCheck,
      });
    }
  }
  blockedCaptures.sort((a, b) => b.value - a.value);

  return {
    square,
    piece: piece.type,
    color: piece.color,
    attacks: attacks.slice(0, 4),
    defends: defends.slice(0, 4),
    controls: controls.slice(0, 8),
    blockedCaptures: blockedCaptures.slice(0, 3),
    attacksTotal: attacks.length,
    defendsTotal: defends.length,
    controlsTotal: controls.length,
  };
}

/** 钉住 / 穿刺：远程子顺着一条线盯着某个子，后面紧挨着同色子或王。 */
function lineTacticsOf(fen: string, color: Color, max = 3): LineTacticFacts[] {
  let game: Chess;
  try {
    game = new Chess(fen);
  } catch {
    return [];
  }

  const foe: Color = color === 'w' ? 'b' : 'w';
  const foeCaptures = movesForColor(fen, foe).filter((move) => move.captured);
  const canReallyCapture = (from: Square, to: Square): boolean =>
    foeCaptures.some((move) => move.from === from && move.to === to);
  const result: LineTacticFacts[] = [];

  for (const row of game.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== color || cell.type === 'k') continue;
      for (const from of game.attackers(cell.square, foe)) {
        const slider = game.get(from);
        if (!slider || !'brq'.includes(slider.type)) continue;
        if (!canReallyCapture(from, cell.square)) continue;

        const behind = firstPieceBeyond(game, from, cell.square);
        if (!behind) continue;
        const tail = game.get(behind);
        if (!tail || tail.color !== color) continue;
        if (tail.type !== 'k' && PIECE_VALUE[tail.type] <= PIECE_VALUE[cell.type]) continue;

        result.push({
          square: cell.square,
          piece: cell.type,
          color,
          value: PIECE_VALUE[cell.type],
          attacker: from,
          attackerPiece: slider.type,
          behind,
          behindPiece: tail.type,
          behindValue: PIECE_VALUE[tail.type],
          toKing: tail.type === 'k',
        });
      }
    }
  }

  result.sort((a, b) => ((b.toKing ? 1 : 0) - (a.toKing ? 1 : 0)) || (b.value - a.value));
  return result.slice(0, max);
}

/** 将杀局面下按规则复算：没有合法着法、王的出路、谁在将军。 */
function mateReasonOf(fen: string): MateReasonFacts | null {
  let game: Chess;
  try {
    game = new Chess(fen);
  } catch {
    return null;
  }
  if (!game.isCheckmate()) return null;

  const mated = game.turn();
  const winner: Color = mated === 'w' ? 'b' : 'w';
  const kingCell = game.board().flat().find((cell) => cell && cell.type === 'k' && cell.color === mated);
  const kingSquare = kingCell?.square ?? null;
  const checkers = kingSquare ? game.attackers(kingSquare, winner) : [];
  const kingMoves = kingSquare ? game.moves({ square: kingSquare, verbose: true }) : [];
  const checkerType = checkers.length > 0 ? (game.get(checkers[0]!)?.type ?? null) : null;
  const guards = checkers.length > 0
    ? game.attackers(checkers[0]!, winner).filter((square) => square !== checkers[0])
    : [];

  return {
    mated,
    winner,
    kingSquare,
    checkers,
    checkersText: checkers.map((square) => {
      const piece = game.get(square);
      return `${piece ? PIECE_NAME[piece.type] : '子'}（${square}）`;
    }).join('、'),
    kingFlightCount: kingMoves.length,
    checkerGuarded: guards.length > 0,
    guardsText: guards.map((square) => {
      const piece = game.get(square);
      return `${piece ? PIECE_NAME[piece.type] : '子'}（${square}）`;
    }).join('、'),
    checkerIsKnight: checkerType === 'n',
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
  fen: string | null,
  beforeFen: string | null,
): EngineFacts | null {
  if (!engine && !engineBefore) return null;

  const beforeMover = engineBefore
    ? scoreForMover(engineBefore.score, color)
    : null;

  let swingText: string | null = null;
  let swingMeaning: SwingMeaning | null = null;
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
      const afterMover = afterScore ? scoreForMover(afterScore, color) : null;
      const beforeMover = afterMover !== null ? afterMover - delta : null;
      // ⚠️ 只看差值大小会把“领先 9 分时掉了 1 分多”写成“亏了”，
      //    和“实际这步不需要批评”自相矛盾。
      //    前后都还在同一档决定性的优势（双方都 ≥ +5）时，波动一律算噪声。
      const sameDecisive = beforeMover !== null && afterMover !== null
        && beforeMover >= 500 && afterMover >= 500;
      if (Math.abs(delta) < 20) {
        swingMeaning = 'flat';
        swingText = '这一步前后基本持平';
      } else if (sameDecisive || (afterMover !== null && afterMover >= 200 && delta >= -100)) {
        swingMeaning = 'noise';
        swingText = '仍在同一档大优；几十分以内的评分变化是引擎噪声，可以忽略';
      } else if (delta > 0) {
        swingMeaning = 'gain';
        swingText = `这一步让走棋方多赚了约 ${(delta / 100).toFixed(1)} 个兵`;
      } else {
        swingMeaning = 'loss';
        swingText = `这一步让走棋方亏了约 ${(Math.abs(delta) / 100).toFixed(1)} 个兵`;
      }
    }
  }

  const afterMover = engine ? scoreForMover(engine.score, color) : null;
  const alternatives = (engineBefore?.alternatives ?? []).map((line: EngineLine) => {
    const alt = scoreForMover(line.score, color);
    const gap = beforeMover !== null && alt !== null ? Math.abs(alt - beforeMover) : null;
    return {
      san: line.move.san,
      scoreText: line.score?.text ?? '—',
      gapText: gap === null ? '' : `比首选差约 ${(gap / 100).toFixed(2)} 个兵`,
      trail: trailOf(beforeFen, line.pvSan ?? []),
    };
  });
  const afterAlternatives = (engine?.alternatives ?? []).map((line: EngineLine) => {
    const alt = scoreForMover(line.score, color);
    const gap = afterMover !== null && alt !== null ? Math.abs(alt - afterMover) : null;
    return {
      san: line.move.san,
      scoreText: line.score?.text ?? '—',
      gapText: gap === null ? '' : `比首选差约 ${(gap / 100).toFixed(2)} 个兵`,
      trail: trailOf(fen, line.pvSan ?? []),
    };
  });

  const playedIsTop = Boolean(engineBefore?.best?.san)
    && normSan(engineBefore?.best?.san ?? '') === normSan(san);
  const playedRank = !engineBefore?.best?.san
    ? null
    : playedIsTop
      ? 1
      : engineBefore.alternatives.find((line) => normSan(line.move.san) === normSan(san))?.rank ?? null;

  return {
    beforeText: engineBefore?.score?.text ?? null,
    afterText: engine?.score?.text ?? null,
    bestSan: engineBefore?.best?.san ?? null,
    bestLine: engineBefore?.pvSan?.slice(0, 4) ?? [],
    bestTrail: trailOf(beforeFen, engineBefore?.pvSan ?? [], 8),
    replySan: engine?.best?.san ?? null,
    replyTo: engine?.best?.to ?? null,
    replyLine: engine?.pvSan?.slice(0, 4) ?? [],
    replyTrail: trailOf(fen, engine?.pvSan ?? [], 8),
    alternatives,
    playedIsTop,
    playedRank,
    hasAlternatives: alternatives.length > 0,
    afterAlternatives,
    swingMeaning,
    swingText,
  };
}

function choiceOf(
  engineBefore: EngineSnapshot | null,
  color: Color,
): ChoiceFacts | null {
  if (!engineBefore?.score) return null;
  if (engineBefore.score.type === 'mate') {
    return { kind: 'mate', gapCp: null, secondSan: null, note: '首选就是杀棋' };
  }

  const best = scoreForMover(engineBefore.score, color);
  if (best === null) return null;

  const scored = engineBefore.alternatives
    .map((line) => ({ san: line.move.san, value: scoreForMover(line.score, color) }))
    .filter((item): item is { san: string; value: number } => item.value !== null);

  if (scored.length === 0) {
    return { kind: 'unknown', gapCp: null, secondSan: null, note: '引擎只给了一条候选，无法比较' };
  }

  const second = Math.max(...scored.map((item) => item.value));
  const secondSan = scored.find((item) => item.value === second)?.san ?? null;
  const gap = Math.max(0, best - second);
  const lead = `${(gap / 100).toFixed(2)} 个兵`;

  if (gap <= 20) {
    return {
      kind: 'equal',
      gapCp: gap,
      secondSan,
      note: `首选和次选只差约 ${lead}，几乎一样，这个局面有好几条路都能走`,
    };
  }
  if (gap <= 50) {
    return {
      kind: 'slight',
      gapCp: gap,
      secondSan,
      note: `首选比次选略好约 ${lead}，但次选也走得`,
    };
  }
  if (gap <= 150) {
    return {
      kind: 'clear',
      gapCp: gap,
      secondSan,
      note: `首选比次选明显好约 ${lead}，这个局面的选择是有讲究的`,
    };
  }
  // v1 口径：只有次选差了一大截，才下“唯一撑得住”的结论。
  return {
    kind: 'only',
    gapCp: gap,
    secondSan,
    note: `首选比次选好了约 ${lead}：这是唯一能撑住的一步，别的走法都要明显吃亏`,
  };
}

function playedVerdictOf(
  engineBefore: EngineSnapshot | null,
  san: string,
  swing: number | null,
  afterMover: number | null,
): { verdict: PlayedVerdict; shouldNotCriticize: boolean } {
  if (!engineBefore) return { verdict: 'unknown', shouldNotCriticize: false };
  if (engineBefore.best?.san === san) {
    return { verdict: 'best', shouldNotCriticize: true };
  }
  if (swing === null) return { verdict: 'unknown', shouldNotCriticize: false };

  const bigAdvantage = afterMover !== null && afterMover >= 200;
  const decisiveAdvantage = afterMover !== null && afterMover >= 500;
  if (swing >= -50 || (bigAdvantage && swing >= -100) || (decisiveAdvantage && swing >= -300)) {
    return { verdict: 'fine', shouldNotCriticize: true };
  }
  if (swing >= -100) return { verdict: 'inaccuracy', shouldNotCriticize: false };
  if (swing >= -250) return { verdict: 'mistake', shouldNotCriticize: false };
  return { verdict: 'blunder', shouldNotCriticize: false };
}

function conflictOf(
  move: MoveFacts | null,
  material: MaterialFacts,
  materialBefore: MaterialFacts | null,
  exchange: ExchangeFacts | null,
  color: Color,
  afterMover: number | null,
  swing: number | null,
  hasMateLine: boolean,
  hasTacticalExplanation: boolean,
): ConflictFacts | null {
  // 引擎已经算出将杀路线时，杀棋本身就是解释，不能再写“无法简单解释”。
  if (hasMateLine) return null;
  // 兑子、或者后续／攻击事实已经能解释这笔亏空时，不允许再说“无法简单解释”。
  if (exchange?.isRecapture || hasTacticalExplanation) return null;

  const materialForMover = color === 'w' ? material.diff : -material.diff;
  const beforeForMover = materialBefore
    ? (color === 'w' ? materialBefore.diff : -materialBefore.diff)
    : null;
  const netGain = beforeForMover === null ? null : materialForMover - beforeForMover;

  // 只有“走完这一步，走棋方子力确实更多、引擎却判他落后”才叫证据冲突。
  // 只是吃了一个子但净子力没变（兑子），或者没有净赚子力，都不算。
  if (materialForMover >= 3 && afterMover !== null && afterMover <= -100) {
    return {
      kind: 'material-vs-engine',
      text: `走完这一步，${sideName(color)}子力多 ${materialForMover} 分，但引擎认为${sideName(color)}明显落后；`
        + `事实卡里的后续和战术事实都对不上这笔差距，仅凭现有材料无法简单解释。`,
    };
  }

  const capturedValue = move?.captured ? PIECE_VALUE[move.captured] : 0;
  if (
    capturedValue >= 3
    && netGain !== null && netGain >= 3
    && swing !== null && swing <= -100
    && afterMover !== null && afterMover <= 0
  ) {
    return {
      kind: 'material-vs-engine',
      text: `走完这一步，${sideName(color)}净多 ${netGain} 分子力，但引擎认为${sideName(color)}落后；`
        + `事实卡里的后续和战术事实都对不上这笔差距，仅凭现有材料无法简单解释。`,
    };
  }

  return null;
}

function previousMoveOf(
  prevFen: string | null,
  prevSan: string | null,
): PreviousMoveFacts | null {
  if (!prevFen || !prevSan) return null;

  try {
    const game = new Chess(prevFen);
    const mover = game.turn();
    const foe: Color = mover === 'w' ? 'b' : 'w';
    const move = game.move(prevSan);
    const parts = [
      `${PIECE_NAME[move.piece]} ${move.from}→${move.to}`,
    ];
    if (move.captured) parts.push(`吃掉${sideName(foe)}${PIECE_NAME[move.captured]}`);
    if (game.isCheck()) parts.push('将军');
    return {
      san: prevSan,
      mover,
      from: move.from,
      to: move.to,
      piece: move.piece,
      captured: move.captured ?? null,
      capturedColor: move.captured ? foe : null,
      summary: parts.join('，'),
    };
  } catch {
    return null;
  }
}

function materialFor(color: Color, material: MaterialFacts): number {
  return color === 'w' ? material.diff : -material.diff;
}

/** 上一步在某一格吃子、这一步在同一格吃回来 —— 这就是兑子。 */
function exchangeOf(
  move: MoveFacts | null,
  previous: PreviousMoveFacts | null,
  color: Color,
  materialPrev: MaterialFacts | null,
  material: MaterialFacts,
): ExchangeFacts | null {
  if (!move?.captured || !previous?.captured) return null;
  if (previous.to !== move.to || previous.mover === color) return null;

  const before = materialPrev ? materialFor(color, materialPrev) : null;
  const now = materialFor(color, material);
  return {
    isRecapture: true,
    previousSan: previous.san,
    square: move.to,
    mover: color,
    capturedBefore: previous.captured,
    capturedNow: move.captured,
    netMaterialForMover: before === null ? 0 : now - before,
    text: `这一步是兑子：上一步${sideName(previous.mover)} ${previous.san} 在 ${move.to} 吃子，`
      + `这一步${sideName(color)}${PIECE_NAME[move.piece]} ${move.from}→${move.to} 在同一格吃回。`,
  };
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
  const threats = immediateThreatsOf(input.fen);
  const loose = {
    white: loosePiecesOf(input.fen, 'w'),
    black: loosePiecesOf(input.fen, 'b'),
  };
  const line = move ? lineFactsOf(input.fen, move, input.color) : null;
  const pieceMap = move ? pieceMapOf(input.fen, move.to) : null;
  const lineTactics = [
    ...lineTacticsOf(input.fen, 'w'),
    ...lineTacticsOf(input.fen, 'b'),
  ];
  const mateReason = mateReasonOf(input.fen);
  const engine = snapshotsToEngineFacts(
    input.color,
    input.engine,
    input.engineBefore,
    input.swing,
    input.san,
    input.fen,
    input.beforeFen,
  );
  const previous = previousMoveOf(input.prevFen, input.prevSan);
  const followUp = followUpOf(input.fen, input.engine?.pvSan ?? []);
  const motifs = buildMotifs(move, threats, line, engine, phase);
  const mate = terminalScore(input.fen);
  const material = materialOf(input.fen);
  const materialBefore = input.beforeFen ? materialOf(input.beforeFen) : null;
  const materialPrev = input.prevFen ? materialOf(input.prevFen) : null;
  const exchange = exchangeOf(move, previous, input.color, materialPrev, material);

  const moverBeforeCp = scoreForMover(input.engineBefore?.score ?? null, input.color);
  const moverAfterCp = scoreForMover(input.engine?.score ?? null, input.color);
  const swingForMover = moverBeforeCp !== null && moverAfterCp !== null
    ? moverAfterCp - moverBeforeCp
    : null;
  const choice = choiceOf(input.engineBefore, input.color);
  const played = playedVerdictOf(
    input.engineBefore,
    input.san,
    swingForMover,
    moverAfterCp,
  );
  const engineEffect = engineEffectOf(input.fen, input.engine?.best?.san ?? null, threats);
  const hasMateLine = input.engine?.score?.type === 'mate'
    || input.engineBefore?.score?.type === 'mate';
  // “全部事实都和分数对不上”才允许说无法解释：
  // 当前能得手的东西、后续发展、引擎这一手造成的攻击，只要有一条能对上，就不报冲突。
  const hasTacticalExplanation = threats.mates.length > 0
    || threats.wins.length > 0
    || Boolean(followUp && (
      (followUp.afterSecondThreats?.mates.length ?? 0) > 0
      || (followUp.afterSecondThreats?.wins.length ?? 0) > 0
      || followUp.afterSecondCaptures.some((capture) => capture.recaptureBy.length === 0)
    ))
    || Boolean(engineEffect?.attackTargets.some((target) => target.recaptureBy.length === 0));
  const conflict = conflictOf(
    move,
    material,
    materialBefore,
    exchange,
    input.color,
    moverAfterCp,
    swingForMover,
    hasMateLine,
    hasTacticalExplanation,
  );
  const protection = move
    ? protectionDeltaOf(input.beforeFen, input.fen, input.color, move.from, move.to)
    : null;
  const playedIsTop = engine?.playedIsTop ?? false;
  const gapForContrast = playedIsTop
    ? null
    : swingForMover !== null ? Math.abs(swingForMover) : null;
  // 实际这步就是首选时，另一条路的保护差别只是“他没选那条路”，不能讲成漏着。
  const contrastKind: ContrastProtectionFacts['kind'] = playedIsTop
    ? 'best'
    : swingForMover === null || swingForMover >= -20 ? 'tradeoff' : 'worse';
  const contrast = move
    ? contrastProtectionOf(
      input.engineBefore,
      input.beforeFen,
      input.color,
      input.san,
      protection,
      contrastKind,
      gapForContrast,
    )
    : null;
  // “另一条路”如果本身就是假想线里的某一手（例如次选 Qa4 又出现在后续线里），
  // 两段会互相打架；这种重复直接丢掉对照段，宁可少讲。
  const contrastUsed = contrast && followUp?.trail.some((item) => item.san === contrast.san)
    ? null
    : contrast;

  return {
    san: input.san,
    ply: input.ply,
    mover: input.color,
    moverName: input.color === 'w' ? '白方' : '黑方',
    fen: input.fen,
    beforeFen: input.beforeFen,
    prevFen: input.prevFen,
    move,
    exchange,
    material,
    phase,
    legalMoves: game.moves().length,
    inCheck: game.isCheck(),
    isForced: Boolean(mate) || game.moves().length === 1,
    threats,
    loose,
    line,
    engine,
    followUp,
    engineEffect,
    pieceMap,
    lineTactics,
    mateReason,
    protection: protection && (protection.gained.length > 0 || protection.lost.length > 0 || protection.opened.length > 0)
      ? protection
      : null,
    contrast: contrastUsed,
    choice,
    conflict,
    playedVerdict: played.verdict,
    shouldNotCriticize: played.shouldNotCriticize,
    moverBeforeCp,
    moverAfterCp,
    swingForMover,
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
