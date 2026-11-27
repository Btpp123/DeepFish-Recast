import { Chess } from 'chess.js';

import { compactScore, evalLabel, sideOf, terminalScore } from '@deepfish/chess-core';
import type { AnalyzeResult } from '@deepfish/contracts';

import { fetchHealth } from '../api/client.js';
import {
  analysisForFen,
  createStore,
  currentCounter,
  currentEval,
  currentFen,
  currentFrame,
  currentLedger,
  currentMove,
} from '../app/store.js';
import type { AppState } from '../app/store.js';
import { createBoard } from '../components/Board.js';
import type { BoardArrow } from '../components/Board.js';
import { createBoardControls } from '../components/BoardControls.js';
import { createCaptureStrip } from '../components/CaptureStrip.js';
import { createEvalBar } from '../components/EvalBar.js';
import { createEvalCurve } from '../components/EvalCurve.js';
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

function arrowsFrom(analysis: AnalyzeResult | null): BoardArrow[] {
  if (!analysis) return [];

  const arrows: BoardArrow[] = [];
  if (analysis.best) {
    arrows.push({
      from: analysis.best.from,
      to: analysis.best.to,
      tone: 'best',
    });
  }
  for (const line of analysis.alternatives) {
    arrows.push({
      from: line.move.from,
      to: line.move.to,
      tone: 'alt',
    });
  }
  return arrows;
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
    block: true,
    onClick: () => void store.analyzeCurrent(),
  });
  analyzeButton.setAttribute('data-testid', 'analyze-button');

  const curve = createEvalCurve({
    onSelect: (index) => store.goTo(index - 1),
    onRetry: () => void store.startScan(),
  });

  const boardZone = el('section', {
    class: 'zone board-zone',
    attrs: { 'aria-label': '棋盘与复盘控制' },
  }, [
    boardRow,
    captureStrip.element,
    controls.element,
    analyzeButton,
    curve.element,
  ]);

  const moveList = createMoveList((index) => store.goTo(index));
  const inspector = createInspector(
    (tab) => store.setTab(tab),
    () => void store.analyzeCurrent(),
    () => void store.explainCurrent(),
  );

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
  let scanScheduledForGame = -1;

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
    const analysis = analysisForFen(state, fen);
    const flipChanged = state.flip !== lastFlip;
    const adjacent = Math.abs(state.cursor - lastCursor) === 1 && !gameChanged;
    const arrows = analysis.status === 'success'
      ? arrowsFrom(analysis.data)
      : [];

    board.show(currentFrame(state), {
      flipped: state.flip,
      animate: adjacent && !flipChanged,
      from: move?.from,
      to: move?.to,
      arrows,
    });

    const evalScore = currentEval(state);
    const evalCp = evalScore?.type === 'cp' ? evalScore.value : null;
    const evalMate = evalScore?.type === 'mate' ? evalScore.value : null;
    evalBar.update(evalCp, evalMate, state.flip);

    const evalText = evalScore ? compactScore(evalCp, evalMate) : '—';
    const evalSide = sideOf(evalCp, evalMate);
    const evalTitle = evalScore
      ? `${evalLabel(evalCp, evalMate)}${evalScore.type === 'cp' ? `（${evalScore.text}）` : ''}`
      : '还没有评估';

    curve.render({
      evals: state.evals,
      cursor: state.cursor,
      scan: state.scan,
      hasGame: Boolean(state.game),
      engineAvailable: state.health.engineAvailable,
    });

    const terminal = fen ? terminalScore(new Chess(fen)) : null;
    const loading = analysis.status === 'loading';
    analyzeButton.disabled = !state.game
      || !state.health.engineAvailable
      || Boolean(terminal)
      || loading
      || state.importing;
    analyzeButton.textContent = loading
      ? '正在分析…'
      : analysis.status === 'success' ? '重新分析' : '分析这一步';

    let analyzeTitle = '';
    if (!state.game) analyzeTitle = '载入棋谱后可用';
    else if (!state.health.engineAvailable) analyzeTitle = '引擎未就绪';
    else if (terminal) analyzeTitle = '这盘棋已经结束';
    else if (loading) analyzeTitle = '正在分析';
    if (analyzeTitle) analyzeButton.title = analyzeTitle;
    else analyzeButton.removeAttribute('title');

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
      evalText,
      evalSide,
      evalTitle,
    });
    inspector.render(state, fen, ledger);
    topbar.render(state);
    emptyOverlay.render(state);

    importSheet.setBusy(state.importing);
    importSheet.setError(state.importError);

    if (
      state.game
      && state.health.engineAvailable
      && state.scan.status === 'idle'
      && state.scan.gameId !== state.gameId
      && scanScheduledForGame !== state.gameId
    ) {
      scanScheduledForGame = state.gameId;
      const scheduledGameId = state.gameId;
      queueMicrotask(() => {
        const current = store.getState();
        if (
          current.gameId === scheduledGameId
          && current.scan.status === 'idle'
          && current.health.engineAvailable
        ) {
          void store.startScan();
        }
      });
    }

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
