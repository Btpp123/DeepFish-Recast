import { Chess, DEFAULT_POSITION } from 'chess.js';

import type {
  Annotation,
  AnnotationQuality,
  GameResult,
  MoveNode,
  ParsedVariation,
  PgnParseResult,
  PgnStats,
} from '@deepfish/contracts';

interface RawAnnotation {
  evalCp: number | null;
  evalMate: number | null;
  clkText: string | null;
  clkMs: number | null;
  suffix: string | null;
  quality: AnnotationQuality;
  comment: string | null;
  bestMove: string | null;
  evalBefore: number | null;
}

interface ScanStats {
  strippedComments: number;
  droppedVariations: number;
  nags: number;
  moveTokens: number;
}

export interface RawVariation {
  atPly: number;
  text: string;
}

export interface ScanResult {
  movetext: string;
  annotations: RawAnnotation[];
  result: GameResult | null;
  stats: ScanStats;
  variations: RawVariation[];
}

export function splitPgn(text: string): { headerBlock: string; movetext: string } {
  const lines = String(text || '').split(/\r?\n/);
  const headerLines: string[] = [];
  let index = 0;

  for (; index < lines.length; index++) {
    const line = (lines[index] ?? '').trim();
    if (line === '') continue;
    if (/^\[/.test(line)) {
      headerLines.push(line);
      continue;
    }
    break;
  }

  return {
    headerBlock: headerLines.join('\n'),
    movetext: lines.slice(index).join('\n'),
  };
}

export function parseHeaders(headerBlock: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const pattern = /\[(\w+)\s+"([^"]*)"\]/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(headerBlock))) {
    const key = match[1];
    const value = match[2];
    if (key !== undefined && value !== undefined) headers[key] = value;
  }
  return headers;
}

function makeAnnotation(): RawAnnotation {
  return {
    evalCp: null,
    evalMate: null,
    clkText: null,
    clkMs: null,
    suffix: null,
    quality: null,
    comment: null,
    bestMove: null,
    evalBefore: null,
  };
}

function hasAnnotation(annotation: RawAnnotation): boolean {
  return (
    annotation.evalCp !== null ||
    annotation.evalMate !== null ||
    annotation.clkText !== null ||
    annotation.suffix !== null ||
    annotation.quality !== null ||
    annotation.comment !== null ||
    annotation.bestMove !== null ||
    annotation.evalBefore !== null
  );
}

/**
 * 扫正文：一边产出能喂给 chess.js 的干净正文，一边产出与主线着法一一对应的评注。
 *
 * 这是 v1 的核心资产：lichess 的 `{ 质量评注 } { [%eval] [%clk] }` 双评注，
 * chess.js 自己解析不了；这里先把评注挑出来，再拼一份干净正文。
 */
export function scanMovetext(movetext: string): ScanResult {
  const kept: string[] = [];
  const annotations: RawAnnotation[] = [];
  let moveCount = 0;
  let variationDepth = 0;
  let index = 0;
  let strippedComments = 0;
  let droppedVariations = 0;
  let nags = 0;
  let result: GameResult | null = null;
  const variations: RawVariation[] = [];
  let openVariation: { atPly: number; start: number } | null = null;
  const length = movetext.length;

  function slot(): RawAnnotation {
    while (annotations.length < moveCount) annotations.push(makeAnnotation());
    const annotation = annotations[moveCount - 1];
    if (annotation) return annotation;

    // 理论上不可达：调用方只在 moveCount > 0 时取 slot。
    const fallback = makeAnnotation();
    annotations.push(fallback);
    return fallback;
  }

  function readUntil(stopChars: string): number {
    let cursor = index;
    while (cursor < length && stopChars.indexOf(movetext.charAt(cursor)) < 0) cursor++;
    return cursor;
  }

  while (index < length) {
    const char = movetext.charAt(index);

    if (char === '{') {
      const end = movetext.indexOf('}', index + 1);
      const body = movetext.slice(index + 1, end < 0 ? length : end);
      index = end < 0 ? length : end + 1;
      strippedComments++;
      if (variationDepth === 0 && moveCount > 0) mergeComment(slot(), body);
      continue;
    }

    if (char === ';') {
      let end = movetext.indexOf('\n', index);
      if (end < 0) end = length;
      const body = movetext.slice(index + 1, end);
      index = end + 1;
      strippedComments++;
      if (variationDepth === 0 && moveCount > 0) mergeComment(slot(), body);
      continue;
    }

    if (char === '(') {
      if (variationDepth === 0) {
        // 主线已经走过 moveCount 步，支线接在最后一步之后（0-based）。
        openVariation = { atPly: moveCount - 1, start: index + 1 };
      }
      variationDepth++;
      index++;
      continue;
    }

    if (char === ')') {
      if (variationDepth === 1 && openVariation) {
        variations.push({
          atPly: openVariation.atPly,
          text: movetext.slice(openVariation.start, index),
        });
        openVariation = null;
      }
      if (variationDepth > 0) variationDepth--;
      index++;
      continue;
    }

    if (char === '%' && (index === 0 || movetext.charAt(index - 1) === '\n')) {
      let end = movetext.indexOf('\n', index);
      if (end < 0) end = length;
      index = end + 1;
      continue;
    }

    if (/\s/.test(char)) {
      index++;
      continue;
    }

    const end = readUntil(' \t\r\n{}();');
    const word = movetext.slice(index, end);
    index = end;

    if (variationDepth > 0) {
      droppedVariations++;
      continue;
    }

    if (/^\$\d+$/.test(word)) {
      nags++;
      continue;
    }

    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(word)) {
      kept.push(word);
      result = word as GameResult;
      continue;
    }

    if (/^\d+\.+$/.test(word)) {
      kept.push(word);
      continue;
    }

    const glued = /^(\d+\.+)(.+)$/.exec(word);
    if (glued) {
      const number = glued[1];
      const san = glued[2];
      if (number) kept.push(number);
      if (san) addMove(san);
      continue;
    }

    addMove(word);
  }

  function addMove(rawToken: string): void {
    const suffixMatch = /^(.*?)([!?]+)$/.exec(rawToken);
    const san = suffixMatch ? suffixMatch[1] ?? '' : rawToken;
    const suffix = suffixMatch ? suffixMatch[2] ?? '' : '';

    if (!san) {
      if (moveCount > 0 && suffix) {
        const annotation = slot();
        if (!annotation.suffix) {
          annotation.suffix = suffix;
          annotation.quality = annotation.quality ?? qualityFromSuffix(suffix);
        }
      }
      return;
    }

    moveCount++;
    kept.push(san);

    if (suffix) {
      const annotation = slot();
      annotation.suffix = suffix;
      if (!annotation.quality) annotation.quality = qualityFromSuffix(suffix);
    }
  }

  while (annotations.length < moveCount) annotations.push(makeAnnotation());

  return {
    movetext: kept.join(' '),
    annotations,
    result,
    stats: { strippedComments, droppedVariations, nags, moveTokens: moveCount },
    variations,
  };
}

function mergeComment(annotation: RawAnnotation, body: string): void {
  if (!body) return;
  let rest = body;

  const evalMatch = /\[%eval\s+(#[+-]?\d+|[+-]?\d+(?:\.\d+)?)\s*\]/.exec(rest);
  if (evalMatch) {
    const value = evalMatch[1];
    if (value) {
      if (value.charAt(0) === '#') annotation.evalMate = Number(value.slice(1));
      else annotation.evalCp = Number(value);
    }
    rest = rest.replace(evalMatch[0], ' ');
  }

  const clockMatch = /\[%clk\s+([\d:.]+)\s*\]/.exec(rest);
  if (clockMatch) {
    const value = clockMatch[1];
    if (value) {
      annotation.clkText = value;
      annotation.clkMs = clockToMs(value);
    }
    rest = rest.replace(clockMatch[0], ' ');
  }

  rest = rest.replace(/\[%\w+[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!rest) return;

  annotation.comment = annotation.comment ? `${annotation.comment} ${rest}` : rest;

  if (!annotation.bestMove) {
    const best = /([A-Za-z][A-Za-z0-9]*(?:=[QRBN])?[+#]?)\s+was best/.exec(rest);
    if (best?.[1]) annotation.bestMove = best[1];
  }

  if (annotation.evalBefore === null) {
    const arrow = /\(([+-]?\d+\.?\d*)\s*→\s*([+-]?\d+\.?\d*)\)/.exec(rest);
    if (arrow?.[1]) annotation.evalBefore = Number(arrow[1]);
  }

  if (!annotation.quality) {
    const quality = /(Blunder|Mistake|Inaccuracy|Best move|Excellent|Good move|Book|Miss|Checkmate is now unavoidable)/i.exec(rest);
    if (quality?.[1]) annotation.quality = qualityFromText(quality[1]);
  }
}

function clockToMs(text: string): number | null {
  const parts = text.split(':').map((part) => Number(part));
  if (parts.some((part) => !Number.isFinite(part))) return null;

  const [first = 0, second = 0, third = 0] = parts;
  if (parts.length === 3) return (first * 3600 + second * 60 + third) * 1000;
  if (parts.length === 2) return (first * 60 + second) * 1000;
  return null;
}

function qualityFromSuffix(suffix: string): AnnotationQuality {
  switch (suffix) {
    case '??':
      return 'blunder';
    case '?':
      return 'mistake';
    case '?!':
      return 'inaccuracy';
    case '!!':
      return 'brilliant';
    case '!':
      return 'good';
    case '!?':
      return 'interesting';
    default:
      return null;
  }
}

function qualityFromText(text: string): AnnotationQuality {
  const normalized = text.toLowerCase();
  if (normalized.startsWith('blunder')) return 'blunder';
  if (normalized.startsWith('mistake')) return 'mistake';
  if (normalized.startsWith('inaccuracy')) return 'inaccuracy';
  if (normalized.startsWith('best')) return 'good';
  if (normalized.startsWith('excellent')) return 'good';
  if (normalized.startsWith('good')) return 'good';
  if (normalized.startsWith('book')) return 'book';
  if (normalized.startsWith('miss')) return 'mistake';
  if (normalized.startsWith('checkmate')) return 'blunder';
  return null;
}

function toAnnotation(raw: RawAnnotation): Annotation {
  return {
    evalCp: raw.evalCp,
    evalMate: raw.evalMate,
    clkText: raw.clkText,
    clkMs: raw.clkMs,
    suffix: raw.suffix,
    quality: raw.quality,
    comment: raw.comment,
    bestMove: raw.bestMove,
    evalBefore: raw.evalBefore,
    source: hasAnnotation(raw) ? 'pgn' : 'none',
  };
}

function normalizeResult(value: string | undefined): GameResult {
  return value === '1-0' || value === '0-1' || value === '1/2-1/2' ? value : '*';
}

/**
 * 把一条单层变着的正文解析成 MoveNode 序列。
 * 读不懂就停在那里 —— 半条真的支线，好过一条编的支线。
 */
function parseVariation(text: string, baseFen: string, atPly: number): MoveNode[] {
  const cleaned = text
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/;[^\n]*/g, ' ')
    .replace(/\([^()]*\)/g, ' ')
    .replace(/\$\d+/g, ' ')
    .replace(/(1-0|0-1|1\/2-1\/2|\*)/g, ' ')
    .replace(/\d+\.+/g, ' ');

  const tokens = cleaned.split(/\s+/).map((token) => token.trim()).filter(Boolean);
  if (tokens.length === 0) return [];

  let game: Chess;
  try {
    game = new Chess(baseFen);
  } catch {
    return [];
  }

  const moves: MoveNode[] = [];
  for (const token of tokens) {
    const san = token.replace(/[!?]+$/, '');
    if (!san || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(san)) continue;

    let move;
    try {
      move = game.move(san);
    } catch {
      break;
    }
    if (!move) break;

    moves.push({
      ply: atPly + moves.length + 2,
      san: move.san,
      uci: `${move.from}${move.to}${move.promotion ?? ''}`,
      from: move.from,
      to: move.to,
      flags: move.flags,
      promotion:
        move.promotion === 'q' || move.promotion === 'r'
        || move.promotion === 'b' || move.promotion === 'n'
          ? move.promotion
          : null,
      beforeFen: move.before,
      afterFen: move.after,
      annotation: toAnnotation(makeAnnotation()),
    });
  }

  return moves;
}

export function parsePgn(text: string): PgnParseResult {
  const raw = String(text || '').trim();
  if (!raw) return { ok: false, error: '棋谱是空的' };

  const warnings: string[] = [];
  const { headerBlock, movetext } = splitPgn(raw);
  const headers = parseHeaders(headerBlock);
  let startFen = headers.FEN || DEFAULT_POSITION;

  const scan = scanMovetext(movetext);

  let rebuiltHeaders = headerBlock;
  if (headers.FEN && !/\[SetUp\s/i.test(headerBlock)) {
    rebuiltHeaders = `${headerBlock}\n[SetUp "1"]`;
  }

  let lastError = '';
  const tryLoad = (pgnText: string): Chess | null => {
    const game = new Chess();
    try {
      game.loadPgn(pgnText);
      return game;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      return null;
    }
  };

  let game = tryLoad(rebuiltHeaders ? `${rebuiltHeaders}\n\n${scan.movetext}` : scan.movetext);
  let usedRawFallback = false;

  if (!game) {
    game = tryLoad(raw);
    if (game) {
      usedRawFallback = true;
      warnings.push('清洗后的正文没能解析成功，已退回原文（这一步拿不到评注）');
    }
  }

  if (!game) {
    return { ok: false, error: lastError || '这段棋谱看不懂' };
  }

  const rawMoves = game.history({ verbose: true });
  if (rawMoves.length === 0) {
    return { ok: false, error: '没能从这段文字里读出任何着法' };
  }

  const firstMove = rawMoves[0];
  if (firstMove?.before) startFen = firstMove.before;

  let rawAnnotations = scan.annotations;
  if (scan.stats.moveTokens !== rawMoves.length) {
    warnings.push(
      `清洗后数出 ${scan.stats.moveTokens} 步，但实际走出了 ${rawMoves.length} 步，` +
        '对不上，为避免评注张冠李戴，本次不显示评注',
    );
    rawAnnotations = rawMoves.map(() => makeAnnotation());
  }
  while (rawAnnotations.length < rawMoves.length) rawAnnotations.push(makeAnnotation());

  const moves: MoveNode[] = rawMoves.map((move, index) => {
    const annotation = rawAnnotations[index] ?? makeAnnotation();
    return {
      ply: index + 1,
      san: move.san,
      uci: `${move.from}${move.to}${move.promotion ?? ''}`,
      from: move.from,
      to: move.to,
      flags: move.flags,
      promotion:
        move.promotion === 'q' ||
        move.promotion === 'r' ||
        move.promotion === 'b' ||
        move.promotion === 'n'
          ? move.promotion
          : null,
      beforeFen: move.before,
      afterFen: move.after,
      annotation: toAnnotation(annotation),
    };
  });

  const variations: ParsedVariation[] = [];
  const startParts = startFen.split(/\s+/);
  const startFull = Number(startParts[5] ?? '1') || 1;
  const startTurn: 'w' | 'b' = startParts[1] === 'b' ? 'b' : 'w';

  function mainIdentity(index: number): { number: number; side: 'w' | 'b' } {
    if (startTurn === 'w') {
      return index % 2 === 0
        ? { number: startFull + index / 2, side: 'w' }
        : { number: startFull + (index - 1) / 2, side: 'b' };
    }
    return index % 2 === 0
      ? { number: startFull + index / 2, side: 'b' }
      : { number: startFull + (index + 1) / 2, side: 'w' };
  }

  for (const rawVariation of scan.variations) {
    // 变着开头是 `N.`（白方）还是 `N...`（黑方）：用它去主线里找被替代的那一步。
    const head = /^\s*(\d+)\s*(\.\.\.|\.)/.exec(rawVariation.text);
    let baseIndex = rawVariation.atPly;
    if (head?.[1] && head[2]) {
      const number = Number(head[1]);
      const side: 'w' | 'b' = head[2] === '...' ? 'b' : 'w';
      const mainIndex = moves.findIndex((_move, index) => {
        const identity = mainIdentity(index);
        return identity.number === number && identity.side === side;
      });
      if (mainIndex >= 0) baseIndex = mainIndex - 1;
    }

    const baseFen = baseIndex < 0 ? startFen : moves[baseIndex]?.afterFen;
    if (!baseFen) continue;
    const variationMoves = parseVariation(rawVariation.text, baseFen, baseIndex);
    if (variationMoves.length > 0) {
      variations.push({ atPly: baseIndex, moves: variationMoves });
    }
  }

  const annotated = rawAnnotations.filter(
    (annotation) =>
      annotation.evalCp !== null ||
      annotation.evalMate !== null ||
      annotation.quality !== null ||
      annotation.clkText !== null,
  );

  const stats: PgnStats = {
    ...scan.stats,
    moves: moves.length,
    annotated: annotated.length,
    blunders: annotated.filter((annotation) => annotation.quality === 'blunder').length,
    mistakes: annotated.filter((annotation) => annotation.quality === 'mistake').length,
    inaccuracies: annotated.filter((annotation) => annotation.quality === 'inaccuracy').length,
    usedRawFallback,
  };

  const headerResult = normalizeResult(headers.Result);
  const result: GameResult =
    scan.result && scan.result !== '*'
      ? scan.result
      : headerResult !== '*'
        ? headerResult
        : '*';

  return { ok: true, headers, startFen, result, moves, variations, warnings, stats };
}

/** 把评注里的评分说成人话（白方视角，单位是兵） */
export function annotationScoreText(annotation: Annotation | null | undefined): string {
  if (!annotation) return '';
  if (annotation.evalMate !== null) {
    if (annotation.evalMate === 0) return '已经将杀';
    return annotation.evalMate > 0
      ? `白方 ${annotation.evalMate} 步杀`
      : `黑方 ${Math.abs(annotation.evalMate)} 步杀`;
  }
  if (annotation.evalCp === null) return '';

  const value = annotation.evalCp;
  const shown = Math.abs(value) >= 10 ? value.toFixed(0) : value.toFixed(2);
  return `${value > 0 ? '+' : ''}${shown}`;
}

/** 评分偏白、偏黑还是均势，用来上色 */
export function annotationSide(annotation: Annotation | null | undefined): 'w' | 'b' | 'eq' {
  if (!annotation) return 'eq';
  if (annotation.evalMate !== null) return annotation.evalMate > 0 ? 'w' : annotation.evalMate < 0 ? 'b' : 'eq';
  if (annotation.evalCp === null) return 'eq';
  if (annotation.evalCp > 0.8) return 'w';
  if (annotation.evalCp < -0.8) return 'b';
  return 'eq';
}

export const QUALITY_LABEL: Record<Exclude<AnnotationQuality, null>, string> = {
  blunder: '漏着',
  mistake: '错着',
  inaccuracy: '不精确',
  good: '好着',
  brilliant: '妙着',
  interesting: '有意思',
  book: '开局谱着',
};
