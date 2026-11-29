import { Chess } from 'chess.js';
import type { Square } from 'chess.js';

import {
  buildPgnWithVariation,
  compactScore,
  evalLabel,
  sideOf,
  terminalScore,
} from '@deepfish/chess-core';
import type { AnalyzeResult, GameDoc } from '@deepfish/contracts';

import { fetchHealth } from '../api/client.js';
import {
  analysisForFen,
  createStore,
  currentCounter,
  currentEvalDetail,
  currentFen,
  currentFrame,
  currentLedger,
  currentMove,
} from '../app/store.js';
import type { AppState } from '../app/store.js';
import { createBoard } from '../components/Board.js';
import type { BoardArrow } from '../components/Board.js';
import { createBoardControls } from '../components/BoardControls.js';
import { createBranchPanel } from '../components/BranchPanel.js';
import { createCaptureStrip } from '../components/CaptureStrip.js';
import { createEvalBar } from '../components/EvalBar.js';
import { createEvalCurve } from '../components/EvalCurve.js';
import { createInspector } from '../components/Inspector.js';
import { createMobileTabs } from '../components/MobileTabs.js';
import { createMoveList } from '../components/MoveList.js';
import { createSettingsPopover } from '../components/SettingsPopover.js';
import { createTopBar } from '../components/TopBar.js';
import { createConfirmDialog } from './confirm-dialog.js';
import { button, el } from './dom.js';
import { createImportSheet } from './import-sheet.js';
import { createPromotionDialog } from './promotion-dialog.js';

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

function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'application/x-chess-pgn;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function exportName(game: GameDoc): string {
  const white = (game.headers.White ?? 'white').replace(/[\\/:*?"<>|]/g, '_');
  const black = (game.headers.Black ?? 'black').replace(/[\\/:*?"<>|]/g, '_');
  return `${white}-${black}.pgn`;
}

export function createAppShell(root: HTMLElement): void {
  const store = createStore();
  const importSheet = createImportSheet({
    onSubmit: (text) => store.loadPgn(text, 'paste'),
  });
  const guard = createConfirmDialog();
  const promotion = createPromotionDialog();
  const settings = createSettingsPopover({
    onChange: (partial) => store.updateSettings(partial),
  });

  let selected: string | null = null;
  let targets: string[] = [];
  let animateNext = false;

  function clearSelection(): void {
    selected = null;
    targets = [];
  }

  async function handleSquare(square: string): Promise<void> {
    const state = store.getState();
    if (!state.game) return;

    const fen = currentFen(state);
    if (!fen) return;

    const chess = new Chess(fen);
    const piece = chess.get(square as Square);
    const own = piece?.color === chess.turn();

    if (!selected) {
      if (!own) return;
      selected = square;
      targets = chess.moves({ square: square as Square, verbose: true }).map((move) => move.to);
      render();
      return;
    }

    if (targets.includes(square)) {
      const from = selected;
      const options = chess.moves({ square: from as Square, verbose: true })
        .filter((move) => move.to === square);
      const needsPromotion = options.some((move) => move.promotion);
      const choice = needsPromotion ? await promotion.ask() : undefined;
      if (needsPromotion && !choice) {
        clearSelection();
        render();
        return;
      }

      const commit = (): void => {
        clearSelection();
        animateNext = true;
        const played = store.playMove(from, square, choice ?? undefined);
        // playMove 内部已经触发过一次渲染（带位移动画），这里不能再渲染一遍，
        // 否则第二次渲染会把动画关掉，棋子直接跳到目标格。
        if (played) return;
        animateNext = false;
        render();
      };

      const latest = store.getState();
      const branch = latest.inBranch ? latest.branch : null;
      const dropped = branch
        ? Math.max(0, branch.moves.length - 1 - branch.cursor)
        : 0;
      if (branch && dropped > 0) {
        guard.open({
          title: '改走会删掉后面的支线着法',
          message: `这条支线现在停在第 ${branch.cursor + 1} 手，再走一步会删掉后面的 ${dropped} 手，删掉后不能恢复。`,
          actions: [
            { label: '继续改走', variant: 'primary', onSelect: commit },
            {
              label: '取消',
              variant: 'quiet',
              onSelect: () => {
                clearSelection();
                render();
              },
            },
          ],
        });
        return;
      }

      commit();
      return;
    }

    if (own) {
      selected = square;
      targets = chess.moves({ square: square as Square, verbose: true }).map((move) => move.to);
    } else {
      clearSelection();
    }
    render();
  }

  function exportCurrent(): void {
    const state = store.getState();
    if (!state.game) return;
    const branch = state.branch
      ? { id: 1, atPly: state.branch.atPly, moves: state.branch.moves }
      : null;
    downloadText(exportName(state.game), buildPgnWithVariation(state.game, branch));
    if (state.branch) store.markBranchExported();
  }

  function requestImport(): void {
    const state = store.getState();
    if (state.branch && state.branchesDirty) {
      guard.open({
        title: '支线还没有导出',
        message: '当前这盘棋有未导出的支线。可以先导出，或者仍然载入新棋谱（当前支线会丢失）。',
        actions: [
          {
            label: '去导出',
            variant: 'primary',
            onSelect: () => {
              exportCurrent();
              importSheet.open();
            },
          },
          { label: '仍然载入', onSelect: () => importSheet.open() },
          { label: '取消', variant: 'quiet', onSelect: () => {} },
        ],
      });
      return;
    }
    importSheet.open();
  }

  function confirmClear(): void {
    guard.open({
      title: '清空支线',
      message: '清空后这条支线不能恢复，主线棋谱不受影响。',
      actions: [
        { label: '清空', variant: 'primary', onSelect: () => store.clearBranch() },
        { label: '取消', variant: 'quiet', onSelect: () => {} },
      ],
    });
  }

  const topbar = createTopBar(requestImport, exportCurrent, () => settings.open());
  const board = createBoard({ onSquareClick: (square) => void handleSquare(square) });
  const evalBar = createEvalBar();
  const emptyOverlay = createEmptyOverlay(requestImport);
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
    onSelect: (index) => store.goToMain(index - 1),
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

  const moveList = createMoveList((index) => store.goToMain(index));
  const branchPanel = createBranchPanel({
    onSelect: (index) => store.selectBranchMove(index),
    onUndo: () => store.branchUndo(),
    onClear: confirmClear,
    onBack: () => store.backToMain(),
    onExport: exportCurrent,
  });
  const inspector = createInspector(
    (tab) => store.setTab(tab),
    () => void store.analyzeCurrent(),
    () => void store.explainCurrent(),
    (depth) => store.updateSettings({ analyzeDepth: depth }),
  );

  const movesZone = el('div', { class: 'zone moves-zone' }, [
    moveList.element,
    branchPanel.element,
  ]);
  const inspectorZone = el('div', { class: 'zone inspector-zone' }, [inspector.element]);
  const mobileTabs = createMobileTabs((tab) => store.setMobileTab(tab));

  const workspace = el('main', { class: 'workspace' }, [
    boardZone,
    movesZone,
    inspectorZone,
  ]);

  const app = el('div', { class: 'app-shell' }, [
    topbar.element,
    workspace,
    mobileTabs.element,
    importSheet.dialog,
    settings.dialog,
    guard.dialog,
    promotion.dialog,
  ]);

  root.replaceChildren(app);

  let lastGameId = -1;
  let lastCursor = -2;
  let lastActive = -2;
  let lastFlip = false;
  let lastView = '';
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
    const activeCursor = state.inBranch ? (state.branch?.cursor ?? -1) : state.cursor;
    const activeTotal = state.inBranch
      ? state.branch?.moves.length ?? 0
      : state.game?.moves.length ?? 0;
    const viewKey = `${state.gameId}:${state.inBranch}`;
    const viewChanged = viewKey !== lastView;
    const cursorChanged = activeCursor !== lastActive;
    if (viewChanged || cursorChanged || gameChanged) {
      clearSelection();
    }
    if (viewChanged) lastView = viewKey;

    const flipChanged = state.flip !== lastFlip;
    const adjacent = !viewChanged && Math.abs(activeCursor - lastActive) === 1 && !gameChanged;
    const animate = (adjacent || animateNext) && !flipChanged && state.warning === null;
    const arrows = state.settings.showArrows && analysis.status === 'success'
      ? arrowsFrom(analysis.data)
      : [];

    board.show(currentFrame(state), {
      flipped: state.flip,
      animate,
      from: move?.from,
      to: move?.to,
      arrows,
      selected,
      targets,
    });
    animateNext = false;

    evalBar.element.hidden = !state.settings.showEvalBar;
    curve.element.hidden = !state.settings.showCurve;
    app.dataset.mobileTab = state.mobileTab;
    app.classList.toggle('hide-move-scores', !state.settings.showMoveScores);
    app.classList.toggle('is-branch', state.inBranch);

    const evalDetail = currentEvalDetail(state);
    const evalScore = evalDetail.score;
    const evalCp = evalScore?.type === 'cp' ? evalScore.value : null;
    const evalMate = evalScore?.type === 'mate' ? evalScore.value : null;
    evalBar.update(evalCp, evalMate, state.flip, {
      approximate: evalDetail.approximate,
      pending: evalDetail.pending,
      depth: evalDetail.depth,
    });

    const evalText = evalDetail.pending
      ? '…'
      : evalScore
        ? compactScore(evalCp, evalMate)
        : '—';
    const evalSide = sideOf(evalCp, evalMate);
    const approximateSuffix = evalDetail.approximate
      ? ` · 快速估算${evalDetail.depth ? `（${evalDetail.depth} 层）` : ''}`
      : '';
    const evalTitle = evalDetail.pending
      ? '支线快速估算中'
      : evalScore
        ? `${evalLabel(evalCp, evalMate)}${evalScore.type === 'cp' ? `（${evalScore.text}）` : ''}${approximateSuffix}`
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
    branchPanel.render(state);
    controls.render({
      hasGame: Boolean(state.game),
      cursor: activeCursor,
      total: activeTotal,
      flip: state.flip,
      status: describePosition(fen),
      counter: currentCounter(state),
      evalText,
      evalSide,
      evalTitle,
    });
    inspector.render(state, fen, ledger);
    settings.render(state.settings);
    mobileTabs.render(state);
    topbar.render(state);
    emptyOverlay.render(state);

    importSheet.setBusy(state.importing);
    importSheet.setError(state.importError);

    if (
      state.game
      && state.health.engineAvailable
      && (state.settings.showCurve || state.settings.showEvalBar)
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
          && (current.settings.showCurve || current.settings.showEvalBar)
        ) {
          void store.startScan();
        }
      });
    }

    lastCursor = state.cursor;
    lastActive = activeCursor;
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

  let healthChecking = false;
  let healthFailures = 0;
  let healthRetryTimer: number | null = null;

  function checkHealth(): void {
    if (healthChecking) return;
    healthChecking = true;
    void fetchHealth().then((result) => {
      healthChecking = false;
      if (!result.ok) {
        store.setHealth({
          status: 'down',
          engineAvailable: false,
          llmConfigured: false,
          error: result.error.message,
        });
        const delay = Math.min(30000, 1000 * 2 ** Math.min(healthFailures, 4));
        healthFailures += 1;
        if (healthRetryTimer !== null) window.clearTimeout(healthRetryTimer);
        healthRetryTimer = window.setTimeout(() => {
          healthRetryTimer = null;
          checkHealth();
        }, delay);
        return;
      }

      healthFailures = 0;
      if (healthRetryTimer !== null) {
        window.clearTimeout(healthRetryTimer);
        healthRetryTimer = null;
      }
      store.setHealth({
        status: 'ok',
        engineAvailable: result.data.engine.available,
        llmConfigured: result.data.llm.configured,
        error: null,
      });
    });
  }

  void checkHealth();
  window.addEventListener('focus', () => {
    if (store.getState().health.status !== 'ok') checkHealth();
  });
}
