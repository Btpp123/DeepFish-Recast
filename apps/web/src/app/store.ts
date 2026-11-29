import { Chess } from 'chess.js';

import {
  buildTimeline,
  captureLedger,
  mergeCaptureLedgers,
  parsePgn,
  terminalScore,
  verifyTimeline,
} from '@deepfish/chess-core';
import type { CaptureLedger, TimelineFrame } from '@deepfish/chess-core';
import type {
  AnalyzeResult,
  ApiError,
  ExplainData,
  ExplainRequest,
  GameDoc,
  MoveNode,
  Score,
} from '@deepfish/contracts';

import {
  analyzePosition,
  evaluatePositions,
  explainPosition,
} from '../api/client.js';

export type Phase = 'empty' | 'loading' | 'ready' | 'error';
export type InspectorTab = 'overview' | 'engine' | 'coach';
export type MobileTab = 'inspector' | 'moves' | 'curve';

/** 单局面分析的思考强度；教练讲棋仍用固定的 18 层。 */
export const ANALYZE_DEPTHS = [12, 16, 18, 20] as const;
export type AnalyzeDepth = (typeof ANALYZE_DEPTHS)[number];
export const DEFAULT_ANALYZE_DEPTH: AnalyzeDepth = 16;

/** 强度越高，愿意等的时间略长；避免高深度总是被同一道时间闸截断。 */
const ANALYZE_TIMEOUT_BY_DEPTH: Record<AnalyzeDepth, number> = {
  12: 3000,
  16: 6000,
  18: 9000,
  20: 12000,
};

/** 支线走棋后的快速估算：强度低、无候选，只求一个大致局势分。 */
export const BRANCH_QUICK_DEPTH = 10;
const BRANCH_QUICK_TIMEOUT_MS = 2000;
const BRANCH_QUICK_DEBOUNCE_MS = 200;

function normalizeAnalyzeDepth(value: unknown, fallback: AnalyzeDepth = DEFAULT_ANALYZE_DEPTH): AnalyzeDepth {
  const depth = Number(value);
  return (ANALYZE_DEPTHS as readonly number[]).includes(depth)
    ? depth as AnalyzeDepth
    : fallback;
}

export interface SettingsState {
  showCurve: boolean;
  showEvalBar: boolean;
  showMoveScores: boolean;
  showArrows: boolean;
  branchAutoEval: boolean;
  scanDepth: number;
  analyzeDepth: AnalyzeDepth;
}

export interface BranchState {
  /** 从主线第 atPly 步之后接出；-1 = 开局。 */
  atPly: number;
  baseFen: string;
  moves: MoveNode[];
  cursor: number;
  timeline: TimelineFrame[];
}

export interface HealthState {
  status: 'checking' | 'ok' | 'down';
  engineAvailable: boolean;
  llmConfigured: boolean;
  error: string | null;
}

export interface AnalysisState {
  status: 'idle' | 'loading' | 'success' | 'error';
  fen: string | null;
  data: AnalyzeResult | null;
  error: ApiError | null;
  /** 发起这次分析时选的强度；用于提示“结果已过期”，与引擎实际达到的深度分开。 */
  requestedDepth: AnalyzeDepth | null;
}

export interface ScanState {
  status: 'idle' | 'running' | 'done' | 'error';
  gameId: number;
  done: number;
  total: number;
  error: ApiError | null;
}

export interface ExplainState {
  status: 'idle' | 'loading' | 'success' | 'error';
  fen: string | null;
  data: ExplainData | null;
  error: ApiError | null;
}

export interface QuickEvalState {
  status: 'idle' | 'loading' | 'success' | 'error';
  fen: string | null;
  score: Score | null;
  depth: number;
  error: ApiError | null;
}

export interface RecapPoint {
  ply: number;
  san: string;
  text: string;
}

export interface AppState {
  phase: Phase;
  importing: boolean;
  importError: string | null;
  warning: string | null;
  game: GameDoc | null;
  timeline: TimelineFrame[];
  cursor: number;
  flip: boolean;
  tab: InspectorTab;
  mobileTab: MobileTab;
  gameId: number;
  health: HealthState;
  evals: Array<Score | null>;
  scan: ScanState;
  analysis: AnalysisState;
  explain: ExplainState;
  quickEval: QuickEvalState;
  recap: RecapPoint[];
  branch: BranchState | null;
  inBranch: boolean;
  branchesDirty: boolean;
  settings: SettingsState;
}

type Listener = (state: AppState) => void;

export interface Store {
  getState: () => AppState;
  subscribe: (listener: Listener) => () => void;
  loadPgn: (text: string, source?: GameDoc['source']) => Promise<boolean>;
  goTo: (index: number) => void;
  goToMain: (index: number) => void;
  step: (delta: number) => void;
  first: () => void;
  last: () => void;
  toggleFlip: () => void;
  setTab: (tab: InspectorTab) => void;
  setMobileTab: (tab: MobileTab) => void;
  setHealth: (health: HealthState) => void;
  startScan: () => Promise<void>;
  analyzeCurrent: () => Promise<void>;
  explainCurrent: () => Promise<void>;
  playMove: (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => boolean;
  selectBranchMove: (index: number) => void;
  branchUndo: () => void;
  clearBranch: () => void;
  backToMain: () => void;
  markBranchExported: () => void;
  updateSettings: (partial: Partial<SettingsState>) => void;
}

const IDLE_ANALYSIS: AnalysisState = {
  status: 'idle',
  fen: null,
  data: null,
  error: null,
  requestedDepth: null,
};

const IDLE_EXPLAIN: ExplainState = {
  status: 'idle',
  fen: null,
  data: null,
  error: null,
};

const IDLE_QUICK_EVAL: QuickEvalState = {
  status: 'idle',
  fen: null,
  score: null,
  depth: BRANCH_QUICK_DEPTH,
  error: null,
};

export const DEFAULT_SETTINGS: SettingsState = {
  showCurve: true,
  showEvalBar: true,
  showMoveScores: true,
  showArrows: true,
  branchAutoEval: true,
  scanDepth: 10,
  analyzeDepth: DEFAULT_ANALYZE_DEPTH,
};

const SETTINGS_KEY = 'deepfish.settings.v1';
/** 支线棋子用单独的号段，避免和主线棋子的身份撞号。 */
const BRANCH_ID_BASE = 1000;

/**
 * 按局面缓存已算过的结果。
 * 放在模块级，是为了让 `analysisForFen` / `explainForFen` 在重新走到某个局面时
 * 能直接把缓存结果交回界面，而不是等到用户再按一次“分析 / 讲讲”。
 */
const analysisCache = new Map<string, AnalyzeResult>();
const explainCache = new Map<string, ExplainData>();
const quickEvalCache = new Map<string, Score | null>();

function loadSettings(): SettingsState {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<SettingsState>;
    const depth = Number(parsed.scanDepth);
    return {
      showCurve: parsed.showCurve !== false,
      showEvalBar: parsed.showEvalBar !== false,
      showMoveScores: parsed.showMoveScores !== false,
      showArrows: parsed.showArrows !== false,
      branchAutoEval: parsed.branchAutoEval !== false,
      scanDepth: Number.isFinite(depth) ? Math.min(18, Math.max(8, Math.round(depth))) : 10,
      analyzeDepth: normalizeAnalyzeDepth(parsed.analyzeDepth),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(settings: SettingsState): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // 本机存储不可用时只影响“设置保持”，不影响复盘。
  }
}

function emptyAnnotation(): MoveNode['annotation'] {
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
    source: 'none',
  };
}

const initialState: AppState = {
  phase: 'empty',
  importing: false,
  importError: null,
  warning: null,
  game: null,
  timeline: [],
  cursor: -1,
  flip: false,
  tab: 'overview',
  mobileTab: 'inspector',
  gameId: 0,
  health: {
    status: 'checking',
    engineAvailable: false,
    llmConfigured: false,
    error: null,
  },
  evals: [],
  scan: {
    status: 'idle',
    gameId: -1,
    done: 0,
    total: 0,
    error: null,
  },
  analysis: IDLE_ANALYSIS,
  explain: IDLE_EXPLAIN,
  quickEval: IDLE_QUICK_EVAL,
  recap: [],
  branch: null,
  inBranch: false,
  branchesDirty: false,
  settings: DEFAULT_SETTINGS,
};

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function createStore(): Store {
  let state: AppState = { ...initialState, settings: loadSettings() };
  const listeners = new Set<Listener>();
  let scanRunId = 0;
  let analysisRunId = 0;
  let explainRunId = 0;
  let quickEvalRunId = 0;
  let quickEvalTimer: ReturnType<typeof setTimeout> | null = null;

  function patch(partial: Partial<AppState>): void {
    state = { ...state, ...partial };
    for (const listener of listeners) listener(state);
  }

  function lineLength(): number {
    return state.game?.moves.length ?? 0;
  }

  function activeLength(): number {
    if (state.inBranch && state.branch) return state.branch.moves.length;
    return lineLength();
  }

  function activeCursor(): number {
    if (state.inBranch && state.branch) return state.branch.cursor;
    return state.cursor;
  }

  function quickEvalKey(fen: string): string {
    return `${fen}|${BRANCH_QUICK_DEPTH}`;
  }

  /**
   * 走棋 / 切换支线局面时，同一帧内先给出“估算中”或缓存结果。
   * 这样评估条不用先退回中性再跳到新分，也不会为了补状态多渲染一次。
   */
  function quickEvalStateFor(
    fen: string | null,
    autoEval = state.settings.branchAutoEval,
  ): QuickEvalState {
    if (
      !fen
      || !autoEval
      || !state.health.engineAvailable
    ) return IDLE_QUICK_EVAL;

    const terminal = terminalScore(new Chess(fen));
    if (terminal) {
      const score: Score = terminal.scoreMate !== null
        ? { type: 'mate', value: terminal.scoreMate, text: terminal.scoreText }
        : { type: 'cp', value: terminal.scoreCp ?? 0, text: terminal.scoreText };
      return { status: 'success', fen, score, depth: BRANCH_QUICK_DEPTH, error: null };
    }

    const cacheKey = quickEvalKey(fen);
    if (quickEvalCache.has(cacheKey)) {
      return {
        status: 'success',
        fen,
        score: quickEvalCache.get(cacheKey) ?? null,
        depth: BRANCH_QUICK_DEPTH,
        error: null,
      };
    }

    return { status: 'loading', fen, score: null, depth: BRANCH_QUICK_DEPTH, error: null };
  }

  function cancelQuickEval(): void {
    if (quickEvalTimer !== null) {
      clearTimeout(quickEvalTimer);
      quickEvalTimer = null;
    }
    quickEvalRunId += 1;
  }

  /**
   * 支线走棋后延迟估算：避开棋子位移动画，并让快速连走的中间局面被后来的局面取代。
   */
  function scheduleQuickEval(delayMs = BRANCH_QUICK_DEBOUNCE_MS): void {
    cancelQuickEval();
    if (
      !state.inBranch
      || !state.branch
      || !state.game
      || !state.settings.branchAutoEval
      || !state.health.engineAvailable
    ) return;

    const fen = currentFen(state);
    if (!fen) return;

    const next = quickEvalStateFor(fen);
    if (next.status === 'success') {
      if (state.quickEval.fen !== fen || state.quickEval.status !== 'success') {
        patch({ quickEval: next });
      }
      return;
    }
    if (state.quickEval.fen !== fen || state.quickEval.status !== 'loading') {
      patch({ quickEval: next });
    }

    const token = quickEvalRunId;
    const gameId = state.gameId;
    quickEvalTimer = setTimeout(() => {
      quickEvalTimer = null;
      void quickEvalFor(fen, gameId, token);
    }, delayMs);
  }

  async function quickEvalFor(fen: string, gameId: number, token: number): Promise<void> {
    if (
      token !== quickEvalRunId
      || gameId !== state.gameId
      || !state.inBranch
      || !state.branch
      || currentFen(state) !== fen
    ) return;

    const terminal = terminalScore(new Chess(fen));
    if (terminal) {
      const score: Score = terminal.scoreMate !== null
        ? { type: 'mate', value: terminal.scoreMate, text: terminal.scoreText }
        : { type: 'cp', value: terminal.scoreCp ?? 0, text: terminal.scoreText };
      quickEvalCache.set(quickEvalKey(fen), score);
      patch({
        quickEval: { status: 'success', fen, score, depth: BRANCH_QUICK_DEPTH, error: null },
      });
      return;
    }

    const cacheKey = quickEvalKey(fen);
    if (quickEvalCache.has(cacheKey)) {
      patch({
        quickEval: {
          status: 'success',
          fen,
          score: quickEvalCache.get(cacheKey) ?? null,
          depth: BRANCH_QUICK_DEPTH,
          error: null,
        },
      });
      return;
    }

    // 正式分析优先：已经算过或正在算同一局面时，不再占一次引擎。
    if (
      analysisCache.has(`${fen}|${state.settings.analyzeDepth}|3`)
      || (state.analysis.fen === fen
        && (state.analysis.status === 'loading' || state.analysis.status === 'success'))
    ) {
      // 这里可能刚由走子置成了 loading；不能让等待态留在这里，否则分析失败后会永久“估算中”。
      if (state.quickEval.status === 'loading' && state.quickEval.fen === fen) {
        patch({ quickEval: IDLE_QUICK_EVAL });
      }
      return;
    }

    patch({
      quickEval: { status: 'loading', fen, score: null, depth: BRANCH_QUICK_DEPTH, error: null },
    });

    const response = await evaluatePositions([fen], BRANCH_QUICK_DEPTH, BRANCH_QUICK_TIMEOUT_MS);

    if (
      token !== quickEvalRunId
      || gameId !== state.gameId
      || !state.inBranch
      || currentFen(state) !== fen
    ) return;

    if (!response.ok) {
      patch({
        quickEval: {
          status: 'error',
          fen,
          score: null,
          depth: BRANCH_QUICK_DEPTH,
          error: response.error,
        },
      });
      return;
    }

    const item = response.data.results[0];
    if (!item || !item.ok) {
      patch({
        quickEval: {
          status: 'error',
          fen,
          score: null,
          depth: BRANCH_QUICK_DEPTH,
          error: item && !item.ok ? item.error : null,
        },
      });
      return;
    }

    quickEvalCache.set(cacheKey, item.score);
    patch({
      quickEval: {
        status: 'success',
        fen,
        score: item.score,
        depth: BRANCH_QUICK_DEPTH,
        error: null,
      },
    });
  }

  return {
    getState: () => state,

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async loadPgn(text, source = 'paste') {
      const raw = text.trim();
      if (!raw) {
        patch({ importError: '先粘贴棋谱，或者选一个样例。' });
        return false;
      }

      const hadGame = Boolean(state.game);
      patch({
        importing: true,
        importError: null,
        phase: hadGame ? state.phase : 'loading',
      });

      await yieldToBrowser();

      const parsed = parsePgn(raw);
      if (!parsed.ok) {
        patch({
          importing: false,
          importError: parsed.error,
          phase: hadGame ? 'ready' : 'error',
        });
        return false;
      }

      let timeline: TimelineFrame[];
      let check: ReturnType<typeof verifyTimeline>;
      let importedBranch: BranchState | null;
      let game: GameDoc;
      try {
        timeline = buildTimeline(parsed.startFen, parsed.moves);
        check = verifyTimeline(timeline, parsed.startFen, parsed.moves);
        const imported = parsed.variations?.[0];
        const importedBaseFen = imported
          ? imported.atPly < 0
            ? parsed.startFen
            : parsed.moves[imported.atPly]?.afterFen ?? parsed.startFen
          : parsed.startFen;
        importedBranch = imported && imported.moves.length > 0
          ? {
            atPly: imported.atPly,
            baseFen: importedBaseFen,
            moves: imported.moves,
            cursor: -1,
            timeline: buildTimeline(importedBaseFen, imported.moves, BRANCH_ID_BASE),
          }
          : null;
        game = {
          headers: parsed.headers,
          startFen: parsed.startFen,
          result: parsed.result,
          moves: parsed.moves,
          source,
        };
      } catch {
        patch({
          importing: false,
          importError: '棋谱能解析，但棋局重建失败。请检查 PGN 里的变着或 FEN 头。',
          phase: hadGame ? 'ready' : 'error',
        });
        return false;
      }

      scanRunId++;
      analysisRunId++;
      explainRunId++;
      cancelQuickEval();
      explainCache.clear();
      analysisCache.clear();
      quickEvalCache.clear();
      const nextGameId = state.gameId + 1;

      patch({
        phase: 'ready',
        importing: false,
        importError: null,
        warning: check.ok ? null : '时间线自检未通过，已关闭动画',
        game,
        timeline,
        cursor: parsed.moves.length - 1,
        gameId: nextGameId,
        tab: 'overview',
        evals: Array<Score | null>(parsed.moves.length + 1).fill(null),
        scan: {
          status: 'idle',
          gameId: -1,
          done: 0,
          total: parsed.moves.length + 1,
          error: null,
        },
        analysis: IDLE_ANALYSIS,
        explain: IDLE_EXPLAIN,
        quickEval: IDLE_QUICK_EVAL,
        recap: [],
        branch: importedBranch,
        inBranch: false,
        branchesDirty: false,
      });
      return true;
    },

    goTo(index) {
      if (state.inBranch && state.branch) {
        const next = Math.max(-1, Math.min(index, state.branch.moves.length - 1));
        if (next === state.branch.cursor) return;
        const branchFen = next < 0
          ? state.branch.baseFen
          : state.branch.moves[next]?.afterFen ?? state.branch.baseFen;
        patch({
          branch: { ...state.branch, cursor: next },
          quickEval: quickEvalStateFor(branchFen),
        });
        scheduleQuickEval();
        return;
      }
      const next = Math.max(-1, Math.min(index, lineLength() - 1));
      if (next === state.cursor) return;
      patch({ cursor: next });
    },

    goToMain(index) {
      const next = Math.max(-1, Math.min(index, lineLength() - 1));
      if (!state.inBranch && next === state.cursor) return;
      cancelQuickEval();
      patch({ inBranch: false, cursor: next, quickEval: IDLE_QUICK_EVAL });
    },

    step(delta) {
      this.goTo(activeCursor() + delta);
    },

    first() {
      this.goTo(-1);
    },

    last() {
      this.goTo(activeLength() - 1);
    },

    toggleFlip() {
      patch({ flip: !state.flip });
    },

    setTab(tab) {
      if (tab === state.tab) return;
      patch({ tab });
    },

    setMobileTab(tab) {
      if (tab === state.mobileTab) return;
      patch({ mobileTab: tab });
    },

    setHealth(health) {
      const wasAvailable = state.health.engineAvailable;
      patch({ health });
      if (health.engineAvailable === wasAvailable) return;
      if (!health.engineAvailable) {
        cancelQuickEval();
        if (state.quickEval.status !== 'idle') patch({ quickEval: IDLE_QUICK_EVAL });
        return;
      }
      if (!state.inBranch || !state.branch) return;
      patch({ quickEval: quickEvalStateFor(currentFen(state)) });
      scheduleQuickEval();
    },

    updateSettings(partial) {
      const settings: SettingsState = {
        ...state.settings,
        ...partial,
        scanDepth: Math.min(18, Math.max(8, Math.round(partial.scanDepth ?? state.settings.scanDepth))),
        analyzeDepth: normalizeAnalyzeDepth(
          partial.analyzeDepth ?? state.settings.analyzeDepth,
          state.settings.analyzeDepth,
        ),
      };
      saveSettings(settings);

      if (!settings.branchAutoEval) {
        cancelQuickEval();
        patch({ settings, quickEval: IDLE_QUICK_EVAL });
        return;
      }

      const autoEvalChanged = settings.branchAutoEval !== state.settings.branchAutoEval;
      if (!autoEvalChanged) {
        patch({ settings });
        return;
      }

      const current = state.inBranch && state.branch ? currentFen(state) : null;
      patch({
        settings,
        quickEval: quickEvalStateFor(current, settings.branchAutoEval),
      });
      scheduleQuickEval();
    },

    playMove(from, to, promotion) {
      const fen = currentFen(state);
      if (!fen || !state.game) return false;

      const branch = state.inBranch ? state.branch : null;
      const atPly = branch ? branch.atPly : state.cursor;
      const baseFen = branch ? branch.baseFen : fen;
      const existing = branch ? branch.moves.slice(0, branch.cursor + 1) : [];

      const chess = new Chess(fen);
      let move;
      try {
        move = chess.move({ from, to, ...(promotion ? { promotion } : {}) });
      } catch {
        return false;
      }
      if (!move) return false;

      const promotionPiece = move.promotion === 'q' || move.promotion === 'r'
        || move.promotion === 'b' || move.promotion === 'n'
        ? move.promotion
        : null;

      const node: MoveNode = {
        ply: atPly + existing.length + 2,
        san: move.san,
        uci: `${from}${to}${promotionPiece ?? ''}`,
        from: move.from,
        to: move.to,
        flags: move.flags,
        promotion: promotionPiece,
        beforeFen: fen,
        afterFen: chess.fen(),
        annotation: emptyAnnotation(),
      };
      const moves = [...existing, node];

      patch({
        branch: {
          atPly,
          baseFen,
          moves,
          cursor: moves.length - 1,
          timeline: buildTimeline(baseFen, moves, BRANCH_ID_BASE),
        },
        inBranch: true,
        branchesDirty: true,
        analysis: IDLE_ANALYSIS,
        explain: IDLE_EXPLAIN,
        quickEval: quickEvalStateFor(node.afterFen),
      });
      scheduleQuickEval();
      return true;
    },

    selectBranchMove(index) {
      if (!state.branch) return;
      const cursor = Math.max(-1, Math.min(index, state.branch.moves.length - 1));
      const branchFen = cursor < 0
        ? state.branch.baseFen
        : state.branch.moves[cursor]?.afterFen ?? state.branch.baseFen;
      patch({
        inBranch: true,
        branch: { ...state.branch, cursor },
        quickEval: quickEvalStateFor(branchFen),
      });
      scheduleQuickEval();
    },

    branchUndo() {
      if (!state.branch) return;
      const cursor = state.branch.cursor;
      // 没停在具体某一手上时没有可悔的着法；支线还在，不要误删末尾。
      if (cursor < 0) return;
      // 悔棋删的是“当前这手及其后的着法”，不是无条件删末尾一手，
      // 否则在支线中间按悔棋会删掉玩家看不到的最后一手。
      const moves = state.branch.moves.slice(0, cursor);
      if (moves.length === 0) {
        cancelQuickEval();
        patch({
          branch: null,
          inBranch: false,
          branchesDirty: false,
          analysis: IDLE_ANALYSIS,
          explain: IDLE_EXPLAIN,
          quickEval: IDLE_QUICK_EVAL,
        });
        return;
      }
      const next = moves.length - 1;
      const branchFen = next < 0
        ? state.branch.baseFen
        : moves[next]?.afterFen ?? state.branch.baseFen;
      patch({
        branch: {
          ...state.branch,
          moves,
          cursor: next,
          timeline: buildTimeline(state.branch.baseFen, moves, BRANCH_ID_BASE),
        },
        inBranch: true,
        branchesDirty: true,
        analysis: IDLE_ANALYSIS,
        explain: IDLE_EXPLAIN,
        quickEval: quickEvalStateFor(branchFen),
      });
      scheduleQuickEval();
    },

    clearBranch() {
      cancelQuickEval();
      patch({
        branch: null,
        inBranch: false,
        branchesDirty: false,
        analysis: IDLE_ANALYSIS,
        explain: IDLE_EXPLAIN,
        quickEval: IDLE_QUICK_EVAL,
      });
    },

    backToMain() {
      if (!state.inBranch) return;
      cancelQuickEval();
      patch({ inBranch: false, quickEval: IDLE_QUICK_EVAL });
    },

    markBranchExported() {
      if (!state.branchesDirty) return;
      patch({ branchesDirty: false });
    },

    async startScan() {
      const game = state.game;
      if (!game || !state.health.engineAvailable || state.scan.status === 'running') return;
      // 曲线和局势条都关掉时不再启动后台扫描（验收 C07）。
      if (!state.settings.showCurve && !state.settings.showEvalBar) return;

      const gameId = state.gameId;
      const runId = ++scanRunId;
      const depth = state.settings.scanDepth;
      const fens = [game.startFen, ...game.moves.map((move) => move.afterFen)];
      const total = fens.length;
      const collected: Array<Score | null> = [];
      const chunkSize = 8;

      patch({
        evals: Array<Score | null>(total).fill(null),
        scan: { status: 'running', gameId, done: 0, total, error: null },
      });

      try {
        for (let start = 0; start < fens.length; start += chunkSize) {
          const chunk = fens.slice(start, start + chunkSize);
          const response = await evaluatePositions(chunk, depth);

          if (runId !== scanRunId || state.gameId !== gameId) return;

          if (!response.ok) {
            patch({
              scan: {
                status: 'error',
                gameId,
                done: collected.length,
                total,
                error: response.error,
              },
            });
            return;
          }

          for (const item of response.data.results) {
            collected.push(item.ok ? item.score : null);
          }

          patch({
            evals: [
              ...collected,
              ...Array<Score | null>(Math.max(total - collected.length, 0)).fill(null),
            ],
            scan: {
              status: 'running',
              gameId,
              done: collected.length,
              total,
              error: null,
            },
          });
        }

        if (runId !== scanRunId || state.gameId !== gameId) return;
        patch({
          scan: { status: 'done', gameId, done: total, total, error: null },
        });
      } catch {
        if (runId !== scanRunId || state.gameId !== gameId) return;
        patch({
          scan: {
            status: 'error',
            gameId,
            done: collected.length,
            total,
            error: { code: 'NETWORK', message: '扫描中断，请重试' },
          },
        });
      }
    },

    async analyzeCurrent() {
      const fen = currentFen(state);
      const game = state.game;
      if (!fen || !game || !state.health.engineAvailable) return;

      const depth = state.settings.analyzeDepth;
      const cacheKey = `${fen}|${depth}|3`;
      if (
        state.analysis.status === 'loading'
        && state.analysis.fen === fen
        && state.analysis.requestedDepth === depth
      ) return;

      const cached = analysisCache.get(cacheKey);
      if (cached) {
        patch({
          tab: 'engine',
          analysis: { status: 'success', fen, data: cached, error: null, requestedDepth: depth },
        });
        return;
      }

      const gameId = state.gameId;
      const inBranch = state.inBranch;
      const evalIndex = state.cursor + 1;
      const runId = ++analysisRunId;

      patch({
        tab: 'engine',
        analysis: { status: 'loading', fen, data: null, error: null, requestedDepth: depth },
      });

      const response = await analyzePosition(fen, {
        depth,
        multipv: 3,
        timeoutMs: ANALYZE_TIMEOUT_BY_DEPTH[depth],
      });

      if (runId !== analysisRunId || state.gameId !== gameId) return;

      if (!response.ok) {
        patch({
          analysis: { status: 'error', fen, data: null, error: response.error, requestedDepth: depth },
        });
        // 支线里本来就该有快速估算；正式分析失败后补一次，避免评估条停在“—”。
        if (inBranch) scheduleQuickEval();
        return;
      }

      analysisCache.set(cacheKey, response.data);

      if (!inBranch && evalIndex >= 0 && evalIndex < state.evals.length) {
        const evals = [...state.evals];
        evals[evalIndex] = response.data.score;
        patch({
          analysis: { status: 'success', fen, data: response.data, error: null, requestedDepth: depth },
          evals,
        });
        return;
      }

      patch({
        analysis: { status: 'success', fen, data: response.data, error: null, requestedDepth: depth },
      });
    },

    async explainCurrent() {
      const game = state.game;
      const move = currentMove(state);
      if (!game || !move) return;

      const fen = move.afterFen;
      if (!state.health.llmConfigured) {
        patch({
          tab: 'coach',
          explain: {
            status: 'error',
            fen,
            data: null,
            error: {
              code: 'NO_KEY',
              message: '还没有配置 DeepSeek 密钥',
              hint: '在 .env 中填写 DEEPSEEK_API_KEY 后重启服务',
            },
          },
        });
        return;
      }

      const cached = explainCache.get(fen);
      if (cached) {
        patch({
          tab: 'coach',
          explain: { status: 'success', fen, data: cached, error: null },
        });
        return;
      }

      if (state.explain.status === 'loading' && state.explain.fen === fen) return;

      const inBranch = state.inBranch && state.branch !== null;
      const prev = inBranch
        ? (state.branch!.cursor > 0 ? state.branch!.moves[state.branch!.cursor - 1] : null)
        : state.cursor > 0 ? game.moves[state.cursor - 1] : null;
      const beforeMoves = inBranch
        ? [
          ...game.moves.slice(0, state.branch!.atPly + 1),
          ...state.branch!.moves.slice(0, state.branch!.cursor),
        ]
        : game.moves.slice(0, state.cursor);
      const color = move.beforeFen.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';
      const request: ExplainRequest = {
        fen,
        beforeFen: move.beforeFen,
        ...(prev ? { prevFen: prev.beforeFen, prevSan: prev.san } : {}),
        ply: move.ply,
        san: move.san,
        color,
        opening: beforeMoves.slice(0, 12).map((item) => item.san),
        history: beforeMoves.slice(-10).map((item) => item.san),
        ...(move.annotation.comment
          ? { annotation: move.annotation.comment.slice(0, 400) }
          : {}),
        // 支线不携带主线的“要点”记忆（验收 E07）。
        recap: inBranch ? [] : state.recap.slice(-5),
        gameOver: terminalScore(new Chess(fen)) !== null,
      };

      const gameId = state.gameId;
      const runId = ++explainRunId;

      patch({
        tab: 'coach',
        explain: { status: 'loading', fen, data: null, error: null },
      });

      const response = await explainPosition(request);

      if (runId !== explainRunId || state.gameId !== gameId) return;

      if (!response.ok) {
        patch({
          explain: { status: 'error', fen, data: null, error: response.error },
        });
        return;
      }

      explainCache.set(fen, response.data);
      const recap = !inBranch && response.data.point
        ? [
          ...state.recap,
          { ply: move.ply, san: move.san, text: response.data.point },
        ].slice(-5)
        : state.recap;

      patch({
        explain: { status: 'success', fen, data: response.data, error: null },
        recap,
      });
    },
  };
}

export function currentFen(state: AppState): string | null {
  if (!state.game) return null;
  if (state.inBranch && state.branch) {
    if (state.branch.cursor < 0) return state.branch.baseFen;
    return state.branch.moves[state.branch.cursor]?.afterFen ?? state.branch.baseFen;
  }
  if (state.cursor < 0) return state.game.startFen;
  return state.game.moves[state.cursor]?.afterFen ?? state.game.startFen;
}

export function currentMove(state: AppState): MoveNode | null {
  if (!state.game) return null;
  if (state.inBranch && state.branch) {
    if (state.branch.cursor < 0) return null;
    return state.branch.moves[state.branch.cursor] ?? null;
  }
  if (state.cursor < 0) return null;
  return state.game.moves[state.cursor] ?? null;
}

export function currentFrame(state: AppState): TimelineFrame {
  if (!state.game) return [];
  if (state.inBranch && state.branch) {
    return state.branch.timeline[state.branch.cursor + 1] ?? [];
  }
  return state.timeline[state.cursor + 1] ?? [];
}

export function currentLedger(state: AppState): CaptureLedger | null {
  if (!state.game) return null;
  if (state.inBranch && state.branch) {
    // 支线从主线某一手接出；吃子账要把主线到分叉点为止的部分一起算上。
    return mergeCaptureLedgers(
      captureLedger(state.timeline, state.branch.atPly + 1),
      captureLedger(state.branch.timeline, state.branch.cursor + 1),
    );
  }
  return captureLedger(state.timeline, state.cursor + 1);
}

export function currentCounter(state: AppState): string {
  if (!state.game) return '共 0 步';
  if (state.inBranch && state.branch) {
    const total = state.branch.moves.length;
    if (state.branch.cursor < 0) return `支线起点 · 共 ${total} 步`;
    return `支线 ${state.branch.cursor + 1} / 共 ${total} 步`;
  }
  const total = state.game.moves.length;
  if (state.cursor < 0) return `开局 · 共 ${total} 步`;
  return `第 ${state.cursor + 1} 步 / 共 ${total} 步`;
}

export function analysisForFen(
  state: AppState,
  fen: string | null,
): AnalysisState {
  if (!fen) return IDLE_ANALYSIS;
  if (state.analysis.fen === fen) return state.analysis;

  // 回到之前算过的局面时，直接显示缓存，不必再按一次分析。
  const depth = state.settings.analyzeDepth;
  const cached = analysisCache.get(`${fen}|${depth}|3`);
  if (!cached) return IDLE_ANALYSIS;
  return {
    status: 'success',
    fen,
    data: cached,
    error: null,
    requestedDepth: depth,
  };
}

export function explainForFen(
  state: AppState,
  fen: string | null,
): ExplainState {
  if (!fen) return IDLE_EXPLAIN;
  if (state.explain.fen === fen) return state.explain;

  // 同理：从支线回到主线、或翻回讲过的局面时，直接显示缓存讲解。
  const cached = explainCache.get(fen);
  if (!cached) return IDLE_EXPLAIN;
  return { status: 'success', fen, data: cached, error: null };
}

export interface CurrentEvalDetail {
  score: Score | null;
  /** 来自支线快速估算，界面上要标成“约”。 */
  approximate: boolean;
  pending: boolean;
  depth: number | null;
}

/**
 * 优先用手动分析的深评分；支线没有正式分析时用快速估算；
 * 主线再退回整局扫描的评分。
 */
export function currentEvalDetail(state: AppState): CurrentEvalDetail {
  const fen = currentFen(state);
  const analysis = analysisForFen(state, fen);
  if (analysis.status === 'success' && analysis.data) {
    return {
      score: analysis.data.score,
      approximate: false,
      pending: false,
      depth: analysis.data.stats.depth,
    };
  }

  if (state.inBranch) {
    const quick = state.quickEval;
    const matches = fen !== null && quick.fen === fen;
    return {
      score: matches && quick.status === 'success' ? quick.score : null,
      approximate: matches && quick.status === 'success',
      pending: matches && quick.status === 'loading',
      depth: matches ? quick.depth : null,
    };
  }

  const index = state.cursor + 1;
  return {
    score: state.evals[index] ?? null,
    approximate: false,
    pending: false,
    depth: null,
  };
}

/** 优先用手动分析的深评分；没有就退回整局扫描或支线快速估算。 */
export function currentEval(state: AppState): Score | null {
  return currentEvalDetail(state).score;
}
