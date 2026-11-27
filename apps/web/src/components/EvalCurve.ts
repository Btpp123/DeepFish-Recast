import { compactScore, normFromScore } from '@deepfish/chess-core';
import type { Score } from '@deepfish/contracts';

import type { ScanState } from '../app/store.js';
import { button, el } from '../ui/dom.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  return node;
}

export interface EvalCurveOptions {
  onSelect: (index: number) => void;
  onRetry: () => void;
}

export interface EvalCurveHandle {
  element: HTMLElement;
  render: (options: {
    evals: Array<Score | null>;
    cursor: number;
    scan: ScanState;
    hasGame: boolean;
    engineAvailable: boolean;
  }) => void;
}

function yFor(score: Score | null): number | null {
  if (!score) return null;
  const norm = normFromScore(
    score.type === 'cp' ? score.value : null,
    score.type === 'mate' ? score.value : null,
  );
  if (norm === null) return null;
  return 50 - norm * 44;
}

function scoreLabel(score: Score | null): string {
  if (!score) return '—';
  return compactScore(
    score.type === 'cp' ? score.value : null,
    score.type === 'mate' ? score.value : null,
  );
}

export function createEvalCurve(options: EvalCurveOptions): EvalCurveHandle {
  const meta = el('span', { class: 'curve-meta', text: '载入棋谱后出现' });
  const retry = button('重试', {
    variant: 'quiet',
    onClick: options.onRetry,
    title: '重新扫描整局',
  });
  retry.classList.add('curve-retry');
  retry.hidden = true;

  const svg = svgEl('svg', {
    class: 'curve-svg',
    viewBox: '0 0 100 100',
    preserveAspectRatio: 'none',
    role: 'img',
    'aria-label': '评估曲线',
  });
  svg.setAttribute('data-testid', 'curve-svg');

  const empty = el('div', { class: 'curve-empty' });
  const tooltip = el('div', { class: 'curve-tooltip' });
  tooltip.hidden = true;

  const progress = el('div', { class: 'curve-progress' }, [
    el('div', { class: 'curve-progress-fill' }),
  ]);
  const progressFill = progress.firstElementChild as HTMLElement;
  progress.hidden = true;

  const currentDot = el('div', { class: 'curve-current-dot' });
  currentDot.hidden = true;
  const body = el('div', { class: 'curve-body' }, [svg, empty, currentDot, tooltip]);
  const element = el('section', {
    class: 'eval-curve',
    attrs: { 'data-testid': 'eval-curve' },
  }, [
    el('header', { class: 'eval-curve-head' }, [
      el('span', { class: 'curve-title', text: '评估曲线' }),
      el('span', { class: 'curve-actions' }, [meta, retry]),
    ]),
    body,
    progress,
  ]);

  return {
    element,

    render({ evals, cursor, scan, hasGame, engineAvailable }) {
      const known = evals
        .map((score, index) => ({ index, score, y: yFor(score) }))
        .filter((point): point is { index: number; score: Score; y: number } =>
          point.score !== null && point.y !== null);

      retry.hidden = scan.status !== 'error';
      progress.hidden = scan.status !== 'running';
      progressFill.style.width = scan.total > 0
        ? `${Math.min(100, (scan.done / scan.total) * 100).toFixed(1)}%`
        : '0%';

      if (!hasGame) meta.textContent = '载入棋谱后出现';
      else if (!engineAvailable) meta.textContent = '引擎未就绪';
      else if (scan.status === 'running') meta.textContent = `扫描 ${scan.done}/${scan.total}`;
      else if (scan.status === 'error') meta.textContent = '扫描中断';
      else if (scan.status === 'done') meta.textContent = `${Math.max(evals.length - 1, 0)} 步`;
      else meta.textContent = '等待扫描';

      svg.replaceChildren();
      svg.style.display = known.length >= 2 ? 'block' : 'none';
      currentDot.hidden = true;

      if (!hasGame || !engineAvailable || known.length < 2) {
        empty.hidden = false;
        if (!hasGame) empty.textContent = '载入棋谱后，这里会出现整局走势。';
        else if (!engineAvailable) empty.textContent = '引擎未就绪，无法扫描整局。';
        else if (scan.status === 'running') empty.textContent = '正在扫描…';
        else if (scan.status === 'error') empty.textContent = '扫描中断，可以重试。';
        else if (scan.status === 'done') empty.textContent = '没有可用的评分。';
        else empty.textContent = '等待扫描…';
        return;
      }

      empty.hidden = true;

      svg.append(svgEl('line', {
        x1: '0', y1: '50', x2: '100', y2: '50',
        class: 'curve-baseline',
      }));

      const lastIndex = Math.max(evals.length - 1, 1);
      const xFor = (index: number): number => (index / lastIndex) * 100;

      const linePath = known
        .map((point, index) => `${index === 0 ? 'M' : 'L'} ${xFor(point.index).toFixed(2)} ${point.y.toFixed(2)}`)
        .join(' ');

      const first = known[0];
      const last = known[known.length - 1];
      if (first && last) {
        const areaPath = [
          `M ${xFor(first.index).toFixed(2)} 50`,
          ...known.map((point) => `L ${xFor(point.index).toFixed(2)} ${point.y.toFixed(2)}`),
          `L ${xFor(last.index).toFixed(2)} 50 Z`,
        ].join(' ');
        svg.append(svgEl('path', { d: areaPath, class: 'curve-area' }));
        svg.append(svgEl('path', {
          d: linePath,
          class: 'curve-line',
          'data-testid': 'curve-line',
        }));
      }

      const currentIndex = cursor + 1;
      if (currentIndex >= 0 && currentIndex < evals.length) {
        const currentX = xFor(currentIndex);
        svg.append(svgEl('line', {
          x1: String(currentX), y1: '0', x2: String(currentX), y2: '100',
          class: 'curve-current-line',
        }));
        const currentScore = evals[currentIndex] ?? null;
        const currentY = yFor(currentScore);
        if (currentY !== null) {
          currentDot.hidden = false;
          currentDot.style.left = `${currentX}%`;
          currentDot.style.top = `${currentY}%`;
        }
      }

      function indexAt(clientX: number): number {
        const rect = svg.getBoundingClientRect();
        if (rect.width === 0) return -1;
        const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
        return Math.round(ratio * lastIndex);
      }

      svg.onmousemove = (event) => {
        const index = indexAt(event.clientX);
        const score = evals[index];
        if (index < 0 || !score) {
          tooltip.hidden = true;
          return;
        }
        const x = xFor(index);
        tooltip.hidden = false;
        tooltip.style.left = `${x}%`;
        tooltip.textContent = `${index === 0 ? '开局' : `第 ${index} 步`} · ${scoreLabel(score)}`;
      };
      svg.onmouseleave = () => {
        tooltip.hidden = true;
      };
      svg.onclick = (event) => {
        const index = indexAt(event.clientX);
        if (index >= 0) options.onSelect(index - 1);
      };
    },
  };
}
