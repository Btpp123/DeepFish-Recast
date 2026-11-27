import type { HealthData } from '@deepfish/contracts';

import { fetchHealth } from '../api/client.js';
import { createBoardPlaceholder } from './board-placeholder.js';
import { button, el } from './dom.js';
import { createImportSheet } from './import-sheet.js';

type ChipState = 'pending' | 'good' | 'warn' | 'bad' | 'muted';

function createChip(label: string): HTMLElement {
  return el('span', {
    class: 'status-chip is-pending',
    attrs: { role: 'status' },
  }, [
    el('span', { class: 'status-dot', attrs: { 'aria-hidden': 'true' } }),
    el('span', { class: 'status-label', text: label }),
  ]);
}

function setChip(
  chip: HTMLElement,
  state: ChipState,
  label: string,
  title?: string,
): void {
  chip.className = `status-chip is-${state}`;
  const labelEl = chip.querySelector<HTMLElement>('.status-label');
  if (labelEl) labelEl.textContent = label;

  if (title) chip.title = title;
  else chip.removeAttribute('title');
}

function createTopBar(options: {
  engineChip: HTMLElement;
  coachChip: HTMLElement;
  onImport: () => void;
}): HTMLElement {
  const brand = el('div', { class: 'brand' }, [
    el('span', { class: 'brand-mark', text: 'DF' }),
    el('span', { class: 'brand-name', text: 'DeepFish' }),
    el('span', { class: 'badge', text: 'v2' }),
  ]);

  const actions = el('div', { class: 'topbar-actions' }, [
    options.engineChip,
    options.coachChip,
    button('载入棋谱', { variant: 'primary', onClick: options.onImport }),
    button('导出', {
      variant: 'ghost',
      disabled: true,
      title: '载入棋谱后可用',
    }),
  ]);

  return el('header', { class: 'topbar' }, [
    brand,
    el('span', { class: 'topbar-game', text: '未载入棋谱' }),
    actions,
  ]);
}

const TRANSPORT_ITEMS = [
  { label: '开局', title: '回到开局' },
  { label: '上一步', title: '上一步' },
  { label: '下一步', title: '下一步' },
  { label: '结尾', title: '跳到结尾' },
] as const;

function createTransport(): HTMLElement {
  return el('div', {
    class: 'transport',
    attrs: { 'aria-label': '复盘翻页' },
  }, TRANSPORT_ITEMS.map((item) => (
    button(item.label, {
      variant: 'ghost',
      disabled: true,
      title: `${item.title}（载入棋谱后可用）`,
    })
  )));
}

function createBoardZone(onImport: () => void): HTMLElement {
  return el('section', {
    class: 'zone board-zone',
    attrs: { 'aria-label': '棋盘与复盘控制' },
  }, [
    createBoardPlaceholder(onImport),
    createTransport(),
    button('分析这一步', {
      variant: 'primary',
      disabled: true,
      title: '载入棋谱后可用',
      block: true,
    }),
    el('div', {
      class: 'curve-slot',
      text: '评估曲线会在扫描后出现',
    }),
  ]);
}

function createMovesPanel(): HTMLElement {
  return el('section', {
    class: 'zone moves-zone',
    attrs: { 'aria-label': '着法列表' },
  }, [
    el('section', { class: 'panel moves-panel' }, [
      el('header', { class: 'panel-head' }, [
        el('h2', { class: 'panel-title', text: '着法' }),
        el('span', { class: 'panel-meta', text: '主线' }),
      ]),
      el('div', { class: 'empty-block' }, [
        el('p', { class: 'empty-title', text: '还没有着法' }),
        el('p', {
          class: 'empty-copy',
          text: '载入棋谱后，这里会按回合列出每一步。',
        }),
      ]),
    ]),
  ]);
}

function createKeyValue(label: string, value: string): HTMLElement {
  return el('div', { class: 'kv' }, [
    el('span', { class: 'kv-label', text: label }),
    el('span', { class: 'kv-value', text: value }),
  ]);
}

function createTabContent(text: string): HTMLElement {
  return el('div', { class: 'tab-content' }, [
    el('div', { class: 'kv-list' }, [
      createKeyValue('轮到', '—'),
      createKeyValue('局面', '未载入'),
      createKeyValue('评估', '—'),
    ]),
    el('p', { class: 'empty-copy', text }),
  ]);
}

function createInspector(): HTMLElement {
  const tabs = [
    {
      id: 'overview',
      label: '概览',
      content: createTabContent('载入棋谱后，这里会显示当前局面的关键事实。'),
    },
    {
      id: 'engine',
      label: '引擎',
      content: createTabContent('选择一步后，点「分析这一步」。'),
    },
    {
      id: 'coach',
      label: '教练',
      content: createTabContent('配置 DeepSeek 密钥后，这里会用大白话讲解。'),
    },
  ];

  const tabButtons: HTMLButtonElement[] = [];
  const panels: HTMLElement[] = [];
  const tablist = el('div', {
    class: 'tabs',
    attrs: { role: 'tablist', 'aria-label': '此刻' },
  });

  function activate(id: string): void {
    tabs.forEach((tab, index) => {
      const selected = tab.id === id;
      const tabButton = tabButtons[index];
      const panel = panels[index];

      if (tabButton) {
        tabButton.setAttribute('aria-selected', String(selected));
        tabButton.tabIndex = selected ? 0 : -1;
      }
      if (panel) panel.hidden = !selected;
    });
  }

  tabs.forEach((tab, index) => {
    const tabButton = button(tab.label, {
      variant: 'quiet',
      onClick: () => activate(tab.id),
    });
    tabButton.className = 'tab';
    tabButton.id = `tab-button-${tab.id}`;
    tabButton.setAttribute('role', 'tab');
    tabButton.setAttribute('aria-selected', index === 0 ? 'true' : 'false');
    tabButton.setAttribute('aria-controls', `tab-${tab.id}`);
    tabButton.tabIndex = index === 0 ? 0 : -1;
    tabButtons.push(tabButton);
    tablist.append(tabButton);

    const panel = el('div', {
      class: 'tab-panel',
      attrs: {
        id: `tab-${tab.id}`,
        role: 'tabpanel',
        'aria-labelledby': `tab-button-${tab.id}`,
      },
    }, [tab.content]);
    panel.hidden = index !== 0;
    panels.push(panel);
  });

  tablist.addEventListener('keydown', (event) => {
    const keyboard = event as KeyboardEvent;
    if (keyboard.key !== 'ArrowLeft' && keyboard.key !== 'ArrowRight') return;

    keyboard.preventDefault();
    const current = tabs.findIndex(
      (_tab, index) => tabButtons[index]?.getAttribute('aria-selected') === 'true',
    );
    const delta = keyboard.key === 'ArrowRight' ? 1 : -1;
    const next = (current + delta + tabs.length) % tabs.length;
    const target = tabs[next];
    if (!target) return;

    activate(target.id);
    tabButtons[next]?.focus();
  });

  return el('section', {
    class: 'zone inspector-zone',
    attrs: { 'aria-label': '此刻' },
  }, [
    el('section', { class: 'panel inspector' }, [
      el('header', { class: 'panel-head' }, [
        el('h2', { class: 'panel-title', text: '此刻' }),
        el('span', { class: 'panel-meta', text: '局面 / 引擎 / 教练' }),
      ]),
      tablist,
      el('div', { class: 'tab-body' }, panels),
    ]),
  ]);
}

function applyHealth(
  data: HealthData,
  engineChip: HTMLElement,
  coachChip: HTMLElement,
): void {
  setChip(
    engineChip,
    data.engine.available ? 'good' : 'warn',
    data.engine.available ? '引擎就绪' : '引擎未就绪',
    data.engine.available
      ? undefined
      : '把 Stockfish 放入 stockfish/，或用 STOCKFISH_PATH 指定',
  );
  setChip(
    coachChip,
    data.llm.configured ? 'good' : 'muted',
    data.llm.configured ? '教练已配置' : '教练未配置',
    data.llm.configured ? undefined : '在 .env 中填写 DEEPSEEK_API_KEY',
  );
}

async function refreshHealth(
  engineChip: HTMLElement,
  coachChip: HTMLElement,
): Promise<void> {
  setChip(engineChip, 'pending', '引擎检测中');
  setChip(coachChip, 'pending', '教练检测中');

  const result = await fetchHealth();
  if (!result.ok) {
    setChip(
      engineChip,
      'bad',
      '后端未连接',
      result.error.hint ?? result.error.message,
    );
    setChip(coachChip, 'bad', '后端未连接', result.error.message);
    return;
  }

  applyHealth(result.data, engineChip, coachChip);
}

export function createAppShell(root: HTMLElement): void {
  const importSheet = createImportSheet();
  const engineChip = createChip('引擎检测中');
  const coachChip = createChip('教练检测中');

  const topbar = createTopBar({
    engineChip,
    coachChip,
    onImport: importSheet.open,
  });

  const workspace = el('main', { class: 'workspace' }, [
    createBoardZone(importSheet.open),
    createMovesPanel(),
    createInspector(),
  ]);

  const app = el('div', { class: 'app-shell' }, [
    topbar,
    workspace,
    importSheet.dialog,
  ]);

  root.replaceChildren(app);
  void refreshHealth(engineChip, coachChip);
}
