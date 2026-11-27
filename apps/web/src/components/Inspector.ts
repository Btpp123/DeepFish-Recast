import { Chess } from 'chess.js';

import { terminalScore } from '@deepfish/chess-core';
import type { CaptureLedger } from '@deepfish/chess-core';

import type { AppState, InspectorTab } from '../app/store.js';
import { currentMove } from '../app/store.js';
import { button, el } from '../ui/dom.js';

export interface InspectorHandle {
  element: HTMLElement;
  render: (state: AppState, fen: string | null, ledger: CaptureLedger | null) => void;
}

const TABS: Array<{ id: InspectorTab; label: string }> = [
  { id: 'overview', label: '概览' },
  { id: 'engine', label: '引擎' },
  { id: 'coach', label: '教练' },
];

function keyValue(label: string, value: string): HTMLElement {
  return el('div', { class: 'kv' }, [
    el('span', { class: 'kv-label', text: label }),
    el('span', { class: 'kv-value', text: value }),
  ]);
}

function note(text: string): HTMLElement {
  return el('p', { class: 'empty-copy', text });
}

function materialText(ledger: CaptureLedger | null): string {
  if (!ledger) return '—';
  if (ledger.diff > 0) return `白方多 ${ledger.diff} 分`;
  if (ledger.diff < 0) return `黑方多 ${Math.abs(ledger.diff)} 分`;
  return '均势';
}

export function createInspector(onTab: (tab: InspectorTab) => void): InspectorHandle {
  const tabButtons: HTMLButtonElement[] = [];
  const panels = new Map<InspectorTab, HTMLElement>();

  const tablist = el('div', {
    class: 'tabs',
    attrs: { role: 'tablist', 'aria-label': '此刻' },
  });

  const tabBody = el('div', { class: 'tab-body' });
  const element = el('section', {
    class: 'panel inspector',
    attrs: { 'data-testid': 'inspector' },
  }, [
    el('header', { class: 'panel-head' }, [
      el('h2', { class: 'panel-title', text: '此刻' }),
      el('span', { class: 'panel-meta', text: '局面 / 引擎 / 教练' }),
    ]),
    tablist,
    tabBody,
  ]);

  function selectTab(tab: InspectorTab, focus = false): void {
    TABS.forEach((item, index) => {
      const button = tabButtons[index];
      if (!button) return;
      const selected = item.id === tab;
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
      if (selected && focus) button.focus();
    });

    for (const [id, panel] of panels) panel.hidden = id !== tab;
    onTab(tab);
  }

  TABS.forEach((item, index) => {
    const tabButton = button(item.label, {
      variant: 'quiet',
      onClick: () => selectTab(item.id),
    });
    tabButton.className = 'tab';
    tabButton.id = `inspector-tab-${item.id}`;
    tabButton.setAttribute('role', 'tab');
    tabButton.setAttribute('aria-selected', index === 0 ? 'true' : 'false');
    tabButton.setAttribute('aria-controls', `inspector-panel-${item.id}`);
    tabButton.setAttribute('data-testid', `inspector-tab-${item.id}`);
    tabButton.tabIndex = index === 0 ? 0 : -1;
    tabButtons.push(tabButton);
    tablist.append(tabButton);

    const panel = el('div', {
      class: 'tab-panel',
      attrs: {
        id: `inspector-panel-${item.id}`,
        role: 'tabpanel',
        'aria-labelledby': `inspector-tab-${item.id}`,
        'data-testid': `inspector-panel-${item.id}`,
      },
    });
    panel.hidden = index !== 0;
    panels.set(item.id, panel);
    tabBody.append(panel);
  });

  tablist.addEventListener('keydown', (event) => {
    const keyboard = event as KeyboardEvent;
    if (keyboard.key !== 'ArrowLeft' && keyboard.key !== 'ArrowRight') return;
    keyboard.preventDefault();

    const current = TABS.findIndex((_tab, index) =>
      tabButtons[index]?.getAttribute('aria-selected') === 'true');
    const delta = keyboard.key === 'ArrowRight' ? 1 : -1;
    const next = (current + delta + TABS.length) % TABS.length;
    const target = TABS[next];
    if (target) selectTab(target.id, true);
  });

  function renderOverview(state: AppState, fen: string | null, ledger: CaptureLedger | null): HTMLElement {
    const panel = panels.get('overview');
    if (!panel) return el('div');

    if (!state.game || !fen) {
      panel.replaceChildren(
        el('div', { class: 'kv-list' }, [
          keyValue('轮到', '—'),
          keyValue('局面', '未载入'),
          keyValue('评估', '—'),
        ]),
        note('载入棋谱后，这里会显示当前局面的关键事实。'),
      );
      return panel;
    }

    const chess = new Chess(fen);
    const terminal = terminalScore(chess);
    const turn = chess.turn() === 'w' ? '白方' : '黑方';
    const situation = terminal?.scoreText ?? (chess.isCheck() ? '将军' : '进行中');
    const lastMove = currentMove(state)?.san ?? '开局';

    panel.replaceChildren(
      el('div', { class: 'kv-list' }, [
        keyValue('轮到', terminal ? '已结束' : turn),
        keyValue('状态', situation),
        keyValue('最后一步', lastMove),
        keyValue('子力', materialText(ledger)),
      ]),
      el('details', { class: 'fen-detail' }, [
        el('summary', { text: '技术细节' }),
        el('code', { text: fen }),
      ]),
    );
    return panel;
  }

  function renderEngine(state: AppState): HTMLElement {
    const panel = panels.get('engine');
    if (!panel) return el('div');

    panel.replaceChildren(
      note(state.game
        ? '阶段 5 接入：这里会显示当前局面的评分、最佳着法与候选路线。'
        : '载入棋谱后可用。'),
    );
    return panel;
  }

  function renderCoach(state: AppState): HTMLElement {
    const panel = panels.get('coach');
    if (!panel) return el('div');

    if (!state.game) {
      panel.replaceChildren(note('载入棋谱后可用。'));
    } else if (!state.health.llmConfigured) {
      panel.replaceChildren(
        note('未配置 DeepSeek 密钥。在 .env 中填写 DEEPSEEK_API_KEY 后刷新。'),
      );
    } else {
      panel.replaceChildren(
        note('阶段 6 接入：这里会用大白话解释对手意图、这一步的好坏和更好的选择。'),
      );
    }
    return panel;
  }

  return {
    element,

    render(state, fen, ledger) {
      TABS.forEach((item, index) => {
        const selected = item.id === state.tab;
        tabButtons[index]?.setAttribute('aria-selected', String(selected));
        if (tabButtons[index]) tabButtons[index].tabIndex = selected ? 0 : -1;
        const panel = panels.get(item.id);
        if (panel) panel.hidden = !selected;
      });

      renderOverview(state, fen, ledger);
      renderEngine(state);
      renderCoach(state);
    },
  };
}
