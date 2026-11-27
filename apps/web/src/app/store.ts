import { Chess } from 'chess.js';

import {
  buildTimeline,
  captureLedger,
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
  gameId: number;
  health: HealthState;
  evals: Array<Score | null>;
  scan: ScanState;
  analysis: AnalysisState;
  explain: ExplainState;
  recap: RecapPoint[];
}

type Listener = (state: AppState) => void;

export interface Store {
  getState: () => AppState;
  subscribe: (listener: Listener) => () => void;
  loadPgn: (text: string, source?: GameDoc['source']) => Promise<boolean>;
  goTo: (index: number) => void;
  step: (delta: number) => void;
  first: () => void;
  last: () => void;
  toggleFlip: () => void;
  setTab: (tab: InspectorTab) => void;
  setHealth: (health: HealthState) => void;
  startScan: () => Promise<void>;
  analyzeCurrent: () => Promise<void>;
  explainCurrent: () => Promise<void>;
}

const IDLE_ANALYSIS: AnalysisState = {
  status: 'idle',
  fen: null,
  data: null,
  error: null,
};

const IDLE_EXPLAIN: ExplainState = {
  status: 'idle',
  fen: null,
  data: null,
  error: null,
};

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
  recap: [],
};

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function createStore(): Store {
  let state = initialState;
  const listeners = new Set<Listener>();
  let scanRunId = 0;
  let analysisRunId = 0;
  let explainRunId = 0;
  const explainCache = new Map<string, ExplainData>();

  function patch(partial: Partial<AppState>): void {
    state = { ...state, ...partial };
    for (const listener of listeners) listener(state);
  }

  function lineLength(): number {
    return state.game?.moves.length ?? 0;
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

      const timeline = buildTimeline(parsed.startFen, parsed.moves);
      const check = verifyTimeline(timeline, parsed.startFen, parsed.moves);
      const game: GameDoc = {
        headers: parsed.headers,
        startFen: parsed.startFen,
        result: parsed.result,
        moves: parsed.moves,
        source,
      };

      scanRunId++;
      analysisRunId++;
      explainRunId++;
      explainCache.clear();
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
        recap: [],
      });
      return true;
    },

    goTo(index) {
      const next = Math.max(-1, Math.min(index, lineLength() - 1));
      if (next === state.cursor) return;
      patch({ cursor: next });
    },

    step(delta) {
      this.goTo(state.cursor + delta);
    },

    first() {
      this.goTo(-1);
    },

    last() {
      this.goTo(lineLength() - 1);
    },

    toggleFlip() {
      patch({ flip: !state.flip });
    },

    setTab(tab) {
      if (tab === state.tab) return;
      patch({ tab });
    },

    setHealth(health) {
      patch({ health });
    },

    async startScan() {
      const game = state.game;
      if (!game || !state.health.engineAvailable || state.scan.status === 'running') return;

      const gameId = state.gameId;
      const runId = ++scanRunId;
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
          const response = await evaluatePositions(chunk, 10);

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
      if (state.analysis.status === 'loading' && state.analysis.fen === fen) return;

      const gameId = state.gameId;
      const evalIndex = state.cursor + 1;
      const runId = ++analysisRunId;

      patch({
        tab: 'engine',
        analysis: { status: 'loading', fen, data: null, error: null },
      });

      const response = await analyzePosition(fen, {
        depth: 16,
        multipv: 3,
        timeoutMs: 6000,
      });

      if (runId !== analysisRunId || state.gameId !== gameId) return;

      if (!response.ok) {
        patch({
          analysis: { status: 'error', fen, data: null, error: response.error },
        });
        return;
      }

      const evals = [...state.evals];
      if (evalIndex >= 0 && evalIndex < evals.length) {
        evals[evalIndex] = response.data.score;
      }

      patch({
        analysis: { status: 'success', fen, data: response.data, error: null },
        evals,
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

      const prev = state.cursor > 0 ? game.moves[state.cursor - 1] : null;
      const color = move.beforeFen.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';
      const request: ExplainRequest = {
        fen,
        beforeFen: move.beforeFen,
        ...(prev ? { prevFen: prev.beforeFen, prevSan: prev.san } : {}),
        ply: move.ply,
        san: move.san,
        color,
        opening: game.moves.slice(0, Math.min(state.cursor, 12)).map((item) => item.san),
        history: game.moves
          .slice(Math.max(0, state.cursor - 10), state.cursor)
          .map((item) => item.san),
        ...(move.annotation.comment
          ? { annotation: move.annotation.comment.slice(0, 400) }
          : {}),
        recap: state.recap.slice(-5),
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
      const recap = response.data.point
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
  if (state.cursor < 0) return state.game.startFen;
  return state.game.moves[state.cursor]?.afterFen ?? state.game.startFen;
}

export function currentMove(state: AppState): MoveNode | null {
  if (!state.game || state.cursor < 0) return null;
  return state.game.moves[state.cursor] ?? null;
}

export function currentFrame(state: AppState): TimelineFrame {
  if (!state.game) return [];
  return state.timeline[state.cursor + 1] ?? [];
}

export function currentLedger(state: AppState): CaptureLedger | null {
  if (!state.game) return null;
  return captureLedger(state.timeline, state.cursor + 1);
}

export function currentCounter(state: AppState): string {
  const total = state.game?.moves.length ?? 0;
  if (!state.game) return '共 0 步';
  if (state.cursor < 0) return `开局 · 共 ${total} 步`;
  return `第 ${state.cursor + 1} 步 / 共 ${total} 步`;
}

export function analysisForFen(
  state: AppState,
  fen: string | null,
): AnalysisState {
  if (!fen || state.analysis.fen !== fen) return IDLE_ANALYSIS;
  return state.analysis;
}

export function explainForFen(
  state: AppState,
  fen: string | null,
): ExplainState {
  if (!fen || state.explain.fen !== fen) return IDLE_EXPLAIN;
  return state.explain;
}

/** 优先用手动分析的深评分；没有就退回整局扫描的评分。 */
export function currentEval(state: AppState): Score | null {
  const analysis = analysisForFen(state, currentFen(state));
  if (analysis.status === 'success' && analysis.data) return analysis.data.score;

  const index = state.cursor + 1;
  return state.evals[index] ?? null;
}
