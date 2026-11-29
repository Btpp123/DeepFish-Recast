import { Chess } from 'chess.js';

import type { GameDoc } from '@deepfish/contracts';

import type { AppState } from '../app/store.js';
import { button, el } from '../ui/dom.js';

export interface TopBarHandle {
  element: HTMLElement;
  render: (state: AppState) => void;
}

type ChipState = 'pending' | 'good' | 'warn' | 'bad' | 'muted';

function createChip(testId: string, label: string): HTMLElement {
  return el('span', {
    class: 'status-chip is-pending',
    attrs: { role: 'status', 'data-testid': testId },
  }, [
    el('span', { class: 'status-dot', attrs: { 'aria-hidden': 'true' } }),
    el('span', { class: 'status-label', text: label }),
  ]);
}

function setChip(chip: HTMLElement, state: ChipState, label: string, title?: string): void {
  chip.className = `status-chip is-${state}`;
  const labelEl = chip.querySelector<HTMLElement>('.status-label');
  if (labelEl) labelEl.textContent = label;
  if (title) chip.title = title;
  else chip.removeAttribute('title');
}

function playerLine(name: string | undefined, elo: string | undefined): string {
  return elo ? `${name}（${elo}）` : name ?? '';
}

function resultText(game: GameDoc): string {
  if (game.result !== '*') return game.result;

  const last = game.moves[game.moves.length - 1];
  if (!last) return '未结束';

  const chess = new Chess(last.afterFen);
  if (chess.isCheckmate()) return chess.turn() === 'b' ? '1-0' : '0-1';
  if (chess.isStalemate() || chess.isDraw()) return '1/2-1/2';
  return '未结束';
}

function gameMeta(state: AppState): string {
  const game = state.game;
  if (!game) return '未载入棋谱';

  const white = game.headers.White
    ? playerLine(game.headers.White, game.headers.WhiteElo)
    : '白方';
  const black = game.headers.Black
    ? playerLine(game.headers.Black, game.headers.BlackElo)
    : '黑方';
  return `${white} 对 ${black} · ${resultText(game)} · ${game.moves.length} 步`;
}

export function createTopBar(
  onImport: () => void,
  onExport: () => void,
  onSettings: () => void,
): TopBarHandle {
  const engineChip = createChip('engine-status', '引擎检测中');
  const coachChip = createChip('coach-status', '教练检测中');
  const gameLabel = el('span', {
    class: 'topbar-game',
    text: '未载入棋谱',
    attrs: { 'data-testid': 'game-meta' },
  });
  const warning = el('span', {
    class: 'topbar-warning',
    attrs: { 'data-testid': 'timeline-warning', hidden: 'true' },
  });

  const brand = el('div', { class: 'brand' }, [
    el('span', { class: 'brand-mark', text: 'DF' }),
    el('span', { class: 'brand-name', text: 'DeepFish' }),
    el('span', { class: 'badge', text: 'v2' }),
  ]);

  const exportButton = button('导出', {
    variant: 'ghost',
    disabled: true,
    onClick: onExport,
  });
  exportButton.setAttribute('data-testid', 'export-pgn');
  exportButton.title = '载入棋谱后可导出';

  const settingsButton = button('设置', { variant: 'ghost', onClick: onSettings });
  settingsButton.setAttribute('data-testid', 'open-settings');

  const actions = el('div', { class: 'topbar-actions' }, [
    engineChip,
    coachChip,
    button('载入棋谱', { variant: 'primary', onClick: onImport }),
    settingsButton,
    exportButton,
  ]);

  return {
    element: el('header', {
      class: 'topbar',
      attrs: { 'data-testid': 'topbar' },
    }, [brand, gameLabel, warning, actions]),

    render(state) {
      gameLabel.textContent = gameMeta(state);
      warning.hidden = !state.warning;
      warning.textContent = state.warning ?? '';
      exportButton.disabled = !state.game;
      if (state.game) exportButton.removeAttribute('title');
      else exportButton.title = '载入棋谱后可导出';
      const health = state.health;

      if (health.status === 'checking') {
        setChip(engineChip, 'pending', '引擎检测中');
        setChip(coachChip, 'pending', '教练检测中');
        return;
      }

      if (health.status === 'down') {
        setChip(engineChip, 'bad', '后端未连接', health.error ?? '确认 npm run dev 正在运行');
        setChip(coachChip, 'bad', '后端未连接', health.error ?? '确认 npm run dev 正在运行');
        return;
      }

      setChip(
        engineChip,
        health.engineAvailable ? 'good' : 'warn',
        health.engineAvailable ? '引擎就绪' : '引擎未就绪',
        health.engineAvailable
          ? undefined
          : '把 Stockfish 放入 stockfish/，或用 STOCKFISH_PATH 指定',
      );
      setChip(
        coachChip,
        health.llmConfigured ? 'good' : 'muted',
        health.llmConfigured ? '教练已配置' : '教练未配置',
        health.llmConfigured ? undefined : '在 .env 中填写 DEEPSEEK_API_KEY',
      );
    },
  };
}
