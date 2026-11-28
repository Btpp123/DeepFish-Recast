export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';

export type AnnotationQuality =
  | 'blunder'
  | 'mistake'
  | 'inaccuracy'
  | 'good'
  | 'brilliant'
  | 'interesting'
  | 'book'
  | null;

export interface Annotation {
  /** 白方视角的兵值，来自 lichess 的 [%eval] */
  evalCp: number | null;
  /** 白方视角的将杀步数，来自 [%eval #N] */
  evalMate: number | null;
  /** 剩余时间，原始文本，例如 "0:14:29" */
  clkText: string | null;
  /** 剩余时间，毫秒 */
  clkMs: number | null;
  /** 着法后缀，例如 "!?" / "??" */
  suffix: string | null;
  quality: AnnotationQuality;
  /** 去掉 [%…] 标记后的评注原文 */
  comment: string | null;
  /** 从 "Qxa6 was best." 里抠出来的推荐着法 */
  bestMove: string | null;
  /** 从 "(0.35 → -1.16)" 里抠出来的变化前评分 */
  evalBefore: number | null;
  source: 'pgn' | 'none';
}

export interface MoveNode {
  /** 从起始局面算起的半回合号，1-based */
  ply: number;
  san: string;
  uci: string;
  from: string;
  to: string;
  /** chess.js 的 flags：c=吃子，e=吃过路兵，k/q=易位，p=升变 */
  flags: string;
  promotion: 'q' | 'r' | 'b' | 'n' | null;
  beforeFen: string;
  afterFen: string;
  annotation: Annotation;
}

export interface PgnStats {
  /** 清洗后数出来的主线着法数 */
  moveTokens: number;
  /** chess.js 实际走出来的着法数 */
  moves: number;
  annotated: number;
  blunders: number;
  mistakes: number;
  inaccuracies: number;
  strippedComments: number;
  droppedVariations: number;
  nags: number;
  usedRawFallback: boolean;
}

export interface ParsedVariation {
  /** 从主线第 atPly 步之后接出；-1 = 开局。 */
  atPly: number;
  moves: MoveNode[];
}

export interface ParsedGame {
  headers: Record<string, string>;
  startFen: string;
  result: GameResult;
  moves: MoveNode[];
  /** 单层支线；更深层的变着仍会被丢弃。 */
  variations?: ParsedVariation[];
  warnings: string[];
  stats: PgnStats;
}

export type PgnParseResult =
  | ({ ok: true } & ParsedGame)
  | { ok: false; error: string };

export interface GameDoc {
  headers: Record<string, string>;
  startFen: string;
  result: GameResult;
  moves: MoveNode[];
  source: 'paste' | 'sample' | 'file';
}

export interface Branch {
  id: number;
  atPly: number;
  moves: MoveNode[];
}
