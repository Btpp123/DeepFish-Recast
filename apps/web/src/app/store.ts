import { buildTimeline, captureLedger, parsePgn, verifyTimeline } from '@deepfish/chess-core';
import type { CaptureLedger, TimelineFrame } from '@deepfish/chess-core';
import type { GameDoc, MoveNode } from '@deepfish/contracts';

export type Phase = 'empty' | 'loading' | 'ready' | 'error';
export type InspectorTab = 'overview' | 'engine' | 'coach';

export interface HealthState {
  status: 'checking' | 'ok' | 'down';
  engineAvailable: boolean;
  llmConfigured: boolean;
  error: string | null;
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
  gameId: 0,
  health: {
    status: 'checking',
    engineAvailable: false,
    llmConfigured: false,
    error: null,
  },
};

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function createStore(): Store {
  let state = initialState;
  const listeners = new Set<Listener>();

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

      // 让“解析中”状态先画出来，再开始同步解析。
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

      patch({
        phase: 'ready',
        importing: false,
        importError: null,
        warning: check.ok ? null : '时间线自检未通过，已关闭动画',
        game,
        timeline,
        cursor: parsed.moves.length - 1,
        gameId: state.gameId + 1,
        tab: 'overview',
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
