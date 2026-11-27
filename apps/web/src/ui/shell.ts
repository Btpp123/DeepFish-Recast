import { Chess } from 'chess.js';

import { fetchHealth } from '../api/client.js';
import {
  createStore,
  currentCounter,
  currentFen,
  currentFrame,
  currentLedger,
  currentMove,
} from '../app/store.js';
import type { AppState } from '../app/store.js';
import { createBoard } from '../components/Board.js';
import { createBoardControls } from '../components/BoardControls.js';
import { createCaptureStrip } from '../components/CaptureStrip.js';
import { createEvalBar } from '../components/EvalBar.js';
import { createInspector } from '../components/Inspector.js';
import { createMoveList } from '../components/MoveList.js';
import { createTopBar } from '../components/TopBar.js';
import { button, el } from './dom.js';
import { createImportSheet } from './import-sheet.js';

function describePosition(fen: string | null): string {
  if (!fen) return '未载入棋谱';

  const chess = new Chess(fen);
  if (chess.isCheckmate()) {
    return chess.turn() === 'w' ? '将杀 · 黑方获胜' : '将杀 · 白方获胜';
  }
  if (chess.isStalemate()) return '逼和';
  if (chess.isDraw()) return '和棋';

  const turn = chess.turn() === 'w' ? '轮到白方' : '轮到黑方';
  return chess.isCheck() ? `${turn} · 将军` : turn;
}

function createEmptyOverlay(onImport: () => void): {
  element: HTMLElement;
  render: (state: AppState) => void;
} {
  const eyebrow = el('p', { class: 'eyebrow', text: '还没有棋谱' });
  const title = el('h2', { class: 'empty-title', text: '从一盘棋开始' });
  const copy = el('p', {
    class: 'empty-copy',
    text: '粘贴 PGN，或先试试内置样例。',
  });

  const element = el('div', {
    class: 'board-empty',
    attrs: { 'data-testid': 'board-empty' },
  }, [
    eyebrow,
    title,
    copy,
    button('载入棋谱', { variant: 'primary', onClick: onImport }),
  ]);

  return {
    element,
    render(state) {
      element.hidden = Boolean(state.game);
      if (state.phase === 'loading') {
        eyebrow.textContent = '正在解析';
        title.textContent = '读取棋谱…';
        copy.textContent = '稍等一下。';
      } else if (state.phase === 'error') {
        eyebrow.textContent = '载入失败';
        title.textContent = '这段棋谱没能读出来';
        copy.textContent = state.importError ?? '检查 PGN 后重试。';
      } else {
        eyebrow.textContent = '还没有棋谱';
        title.textContent = '从一盘棋开始';
        copy.textContent = '粘贴 PGN，或先试试内置样例。';
      }
    },
  };
}

function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement
    && Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

export function createAppShell(root: HTMLElement): void {
  const store = createStore();
  const importSheet = createImportSheet({
    onSubmit: (text) => store.loadPgn(text, 'paste'),
  });

  const topbar = createTopBar(importSheet.open);
  const board = createBoard();
  const evalBar = createEvalBar();
  const emptyOverlay = createEmptyOverlay(importSheet.open);
  const captureStrip = createCaptureStrip();

  const boardWrap = el('div', { class: 'board-wrap' }, [
    board.element,
    emptyOverlay.element,
  ]);

  const boardRow = el('div', { class: 'board-row' }, [
    evalBar.element,
    boardWrap,
  ]);

  const controls = createBoardControls({
    onFirst: () => store.first(),
    onPrev: () => store.step(-1),
    onNext: () => store.step(1),
    onLast: () => store.last(),
    onFlip: () => store.toggleFlip(),
  });

  const analyzeButton = button('分析这一步', {
    variant: 'primary',
    disabled: true,
    title: '阶段 5 接入',
    block: true,
  });

  const curveSlot = el('div', {
    class: 'curve-slot',
    text: '评估曲线将在阶段 5 接入',
  });

  const boardZone = el('section', {
    class: 'zone board-zone',
    attrs: { 'aria-label': '棋盘与复盘控制' },
  }, [
    boardRow,
    captureStrip.element,
    controls.element,
    analyzeButton,
    curveSlot,
  ]);

  const moveList = createMoveList((index) => store.goTo(index));
  const inspector = createInspector((tab) => store.setTab(tab));

  const workspace = el('main', { class: 'workspace' }, [
    boardZone,
    moveList.element,
    inspector.element,
  ]);

  const app = el('div', { class: 'app-shell' }, [
    topbar.element,
    workspace,
    importSheet.dialog,
  ]);

  root.replaceChildren(app);

  let lastGameId = -1;
  let lastCursor = -2;
  let lastFlip = false;

  function render(): void {
    const state = store.getState();
    const gameChanged = state.gameId !== lastGameId;

    if (gameChanged) {
      board.reset();
      moveList.reset();
      lastGameId = state.gameId;
    }

    const move = currentMove(state);
    const fen = currentFen(state);
    const ledger = currentLedger(state);
    const flipChanged = state.flip !== lastFlip;
    const adjacent = Math.abs(state.cursor - lastCursor) === 1 && !gameChanged;

    board.show(currentFrame(state), {
      flipped: state.flip,
      animate: adjacent && !flipChanged,
      from: move?.from,
      to: move?.to,
    });
    evalBar.update(null, null, state.flip);

    captureStrip.element.hidden = !state.game;
    captureStrip.render(ledger);
    moveList.render(state.game, state.cursor, state.phase);
    controls.render({
      hasGame: Boolean(state.game),
      cursor: state.cursor,
      total: state.game?.moves.length ?? 0,
      flip: state.flip,
      status: describePosition(fen),
      counter: currentCounter(state),
    });
    inspector.render(state, fen, ledger);
    topbar.render(state);
    emptyOverlay.render(state);

    importSheet.setBusy(state.importing);
    importSheet.setError(state.importError);

    lastCursor = state.cursor;
    lastFlip = state.flip;
  }

  store.subscribe(render);
  render();

  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (isTypingTarget(event.target)) return;
    if (document.querySelector('dialog[open]')) return;

    const state = store.getState();
    if (!state.game) return;

    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault();
        store.step(-1);
        break;
      case 'ArrowRight':
        event.preventDefault();
        store.step(1);
        break;
      case 'Home':
        event.preventDefault();
        store.first();
        break;
      case 'End':
        event.preventDefault();
        store.last();
        break;
      case 'f':
      case 'F':
        event.preventDefault();
        store.toggleFlip();
        break;
      default:
        break;
    }
  });

  void fetchHealth().then((result) => {
    if (!result.ok) {
      store.setHealth({
        status: 'down',
        engineAvailable: false,
        llmConfigured: false,
        error: result.error.message,
      });
      return;
    }

    store.setHealth({
      status: 'ok',
      engineAvailable: result.data.engine.available,
      llmConfigured: result.data.llm.configured,
      error: null,
    });
  });
}
