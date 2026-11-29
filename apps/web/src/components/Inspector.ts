import { Chess } from 'chess.js';

import {
  compactScore,
  evalLabel,
  formatPvLine,
  gapVsBest,
  terminalScore,
} from '@deepfish/chess-core';
import type { CaptureLedger, ScorePair } from '@deepfish/chess-core';
import type { Score } from '@deepfish/contracts';

import type { AnalyzeDepth, AppState, ExplainState, InspectorTab } from '../app/store.js';
import {
  analysisForFen,
  currentMove,
  explainForFen,
} from '../app/store.js';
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

const DEPTH_OPTIONS: Array<{ value: AnalyzeDepth; label: string }> = [
  { value: 12, label: '12 · 快速' },
  { value: 16, label: '16 · 推荐' },
  { value: 18, label: '18 · 深入' },
  { value: 20, label: '20 · 最强' },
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

function scorePair(score: Score | null): ScorePair {
  if (!score) return {};
  return score.type === 'cp' ? { scoreCp: score.value } : { scoreMate: score.value };
}

function scoreDisplay(score: Score | null): string {
  if (!score) return '—';
  if (score.type === 'cp') return score.text;
  return compactScore(null, score.value);
}

function cleanParagraph(text: string): string {
  return text.replace(/\*\*/g, '').replace(/^[-*]\s+/, '').trim();
}

function explanationBody(explain: ExplainState): HTMLElement[] {
  const data = explain.data;
  if (!data) return [];

  const paragraphs = data.text
    .split(/\n+/)
    .map(cleanParagraph)
    .filter(Boolean)
    .map((text) => el('p', { class: 'coach-paragraph', text }));

  const nodes: HTMLElement[] = [
    el('div', {
      class: 'coach-text',
      attrs: { 'data-testid': 'coach-text' },
    }, paragraphs),
  ];

  if (data.point) {
    nodes.push(el('div', {
      class: 'coach-point',
      attrs: { 'data-testid': 'coach-point' },
    }, [
      el('span', { class: 'coach-point-label', text: '要点' }),
      el('p', { class: 'coach-point-text', text: data.point }),
    ]));
  }

  return nodes;
}

export function createInspector(
  onTab: (tab: InspectorTab) => void,
  onAnalyze: () => void,
  onExplain: () => void,
  onAnalyzeDepth: (depth: AnalyzeDepth) => void,
): InspectorHandle {
  const tabButtons: HTMLButtonElement[] = [];
  const panels = new Map<InspectorTab, HTMLElement>();

  const depthSelect = el('select', {
    class: 'settings-select',
    attrs: { id: 'analysis-strength', 'data-testid': 'analysis-strength' },
  }, DEPTH_OPTIONS.map((option) => el('option', {
    text: option.label,
    attrs: { value: String(option.value) },
  })));
  depthSelect.addEventListener('change', () => {
    onAnalyzeDepth(Number(depthSelect.value) as AnalyzeDepth);
  });

  function analysisActions(label: string): HTMLElement {
    const run = button(label, { variant: 'ghost', onClick: onAnalyze });
    run.setAttribute('data-testid', 'analysis-run');
    return el('div', { class: 'analysis-actions' }, [
      run,
      el('label', { class: 'analysis-strength' }, [
        el('span', { text: '思考强度' }),
        depthSelect,
      ]),
    ]);
  }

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

  function renderEngine(state: AppState, fen: string | null): HTMLElement {
    const panel = panels.get('engine');
    if (!panel) return el('div');

    if (!state.game || !fen) {
      panel.replaceChildren(note('载入棋谱后可用。'));
      return panel;
    }

    if (!state.health.engineAvailable) {
      panel.replaceChildren(
        note('引擎未就绪。把 Stockfish 放进 stockfish/，或用 STOCKFISH_PATH 指定后重启。'),
      );
      return panel;
    }

    const terminal = terminalScore(new Chess(fen));
    if (terminal) {
      panel.replaceChildren(note(`这盘棋已经结束：${terminal.scoreText}。`));
      return panel;
    }

    const analysis = analysisForFen(state, fen);

    if (analysis.status === 'loading') {
      panel.replaceChildren(el('div', {
        class: 'analysis-loading',
        attrs: { 'data-testid': 'analysis-loading' },
      }, [
        el('span', { class: 'loading-dot', attrs: { 'aria-hidden': 'true' } }),
        '正在算这一步…',
      ]));
      return panel;
    }

    if (analysis.status === 'error') {
      depthSelect.value = String(state.settings.analyzeDepth);
      panel.replaceChildren(
        el('p', {
          class: 'form-error',
          text: analysis.error?.message ?? '分析失败，请重试。',
          attrs: { 'data-testid': 'analysis-error' },
        }),
        note(analysis.error?.hint ?? '可以重试，或者先翻到别的步。'),
        analysisActions('重试分析'),
      );
      return panel;
    }

    if (analysis.status === 'idle' || !analysis.data) {
      depthSelect.value = String(state.settings.analyzeDepth);
      panel.replaceChildren(
        note('还没有分析这一步。'),
        analysisActions('分析这一步'),
      );
      return panel;
    }

    const data = analysis.data;
    const score = data.score;
    const label = score
      ? evalLabel(
        score.type === 'cp' ? score.value : null,
        score.type === 'mate' ? score.value : null,
      )
      : '暂无评分';

    const requestedDepth = analysis.requestedDepth;
    const staleDepth = requestedDepth !== null && requestedDepth !== state.settings.analyzeDepth
      ? requestedDepth
      : null;
    depthSelect.value = String(state.settings.analyzeDepth);

    const candidates = data.alternatives.length > 0
      ? el('div', {
        class: 'candidate-list',
        attrs: { 'data-testid': 'analysis-candidates' },
      }, data.alternatives.map((line) => {
        const gap = gapVsBest(scorePair(score), scorePair(line.score));
        return el('div', { class: 'candidate-item' }, [
          el('div', { class: 'candidate-row' }, [
            el('span', { class: 'candidate-rank', text: `#${line.rank}` }),
            el('span', { class: 'candidate-move', text: line.move.san }),
            el('span', {
              class: 'candidate-anchor',
              text: `${line.move.from}→${line.move.to}`,
            }),
            el('span', { class: 'candidate-score', text: scoreDisplay(line.score) }),
            el('span', { class: 'candidate-gap', text: gap }),
          ]),
          line.pvSan.length > 0
            ? el('div', { class: 'candidate-pv' }, [
              el('span', { class: 'pv-label', text: '后续' }),
              el('code', { text: formatPvLine(line.pvSan, fen, 8) }),
            ])
            : null,
        ]);
      }))
      : null;

    const children: Array<HTMLElement | null> = [
      el('div', {
        class: 'analysis-summary',
        attrs: { 'data-testid': 'analysis-summary' },
      }, [
        el('span', { class: 'analysis-score', text: scoreDisplay(score) }),
        el('span', { class: 'analysis-label', text: label }),
      ]),
      el('div', {
        class: 'analysis-best',
        attrs: { 'data-testid': 'analysis-best' },
      }, [
        el('span', { class: 'analysis-kicker', text: '引擎建议' }),
        el('span', {
          class: 'analysis-best-move',
          text: data.best?.san ?? '没有可用着法',
        }),
        data.best
          ? el('span', {
            class: 'analysis-best-anchor',
            text: `${data.best.from}→${data.best.to}`,
          })
          : null,
        el('span', { class: 'analysis-depth', text: `深度 ${data.stats.depth}` }),
      ]),
      candidates,
      data.pvSan.length > 0
        ? el('div', { class: 'analysis-pv' }, [
          el('span', { class: 'analysis-kicker', text: '首选后续' }),
          el('span', { class: 'pv-moves', text: formatPvLine(data.pvSan, fen, 8) }),
        ])
        : null,
      staleDepth !== null
        ? el('p', {
          class: 'analysis-stale',
          attrs: { 'data-testid': 'analysis-stale' },
          text: `当前显示的是深度 ${staleDepth} 的结果，已选 ${state.settings.analyzeDepth}。点“按新强度重算”更新。`,
        })
        : null,
      el('details', { class: 'analysis-details' }, [
        el('summary', { text: '技术细节' }),
        el('div', {
          class: 'analysis-stats',
          text: `${requestedDepth !== null ? `请求 ${requestedDepth} 层 · ` : ''}实际 ${data.stats.depth} 层 · 节点 ${data.stats.nodes ?? '—'} · 用时 ${data.stats.wallMs} ms`,
        }),
      ]),
      analysisActions(staleDepth !== null ? '按新强度重算' : '重新分析'),
    ];

    panel.replaceChildren(
      ...children.filter((node): node is HTMLElement => node !== null),
    );

    return panel;
  }

  function renderCoach(state: AppState, fen: string | null): HTMLElement {
    const panel = panels.get('coach');
    if (!panel) return el('div');

    if (!state.game || !fen) {
      panel.replaceChildren(note('载入棋谱后可用。'));
      return panel;
    }

    const activeCursor = state.inBranch ? (state.branch?.cursor ?? -1) : state.cursor;
    if (activeCursor < 0) {
      panel.replaceChildren(note('这是开局。先翻到一步棋，再让教练讲。'));
      return panel;
    }

    if (!state.health.llmConfigured) {
      panel.replaceChildren(
        note('未配置 DeepSeek 密钥。在 .env 中填写 DEEPSEEK_API_KEY 后重启服务。'),
      );
      return panel;
    }

    const explain = explainForFen(state, fen);

    if (explain.status === 'loading') {
      panel.replaceChildren(el('div', {
        class: 'analysis-loading',
        attrs: { 'data-testid': 'coach-loading' },
      }, [
        el('span', { class: 'loading-dot', attrs: { 'aria-hidden': 'true' } }),
        '正在组织语言…',
      ]));
      return panel;
    }

    if (explain.status === 'error') {
      panel.replaceChildren(
        el('p', {
          class: 'form-error',
          text: explain.error?.message ?? '讲解失败，请重试。',
          attrs: { 'data-testid': 'coach-error' },
        }),
        note(explain.error?.hint ?? '可以重试，或者先翻到别的步。'),
        button('重试讲解', { variant: 'ghost', onClick: onExplain }),
      );
      return panel;
    }

    if (explain.status === 'success' && explain.data) {
      panel.replaceChildren(...explanationBody(explain));
      return panel;
    }

    const explainButton = button('讲讲这一步', {
      variant: 'ghost',
      onClick: onExplain,
    });
    explainButton.setAttribute('data-testid', 'coach-explain');

    panel.replaceChildren(
      note('让教练用大白话讲讲这一步：他想干什么、走了之后怎么样、有没有更好的选择。'),
      explainButton,
    );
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
      renderEngine(state, fen);
      renderCoach(state, fen);
    },
  };
}
