import { compactScore, normFromScore, whiteFraction } from '@deepfish/chess-core';

import { el } from '../ui/dom.js';

export interface EvalBarHandle {
  element: HTMLElement;
  update: (
    scoreCp: number | null,
    scoreMate: number | null,
    flipped: boolean,
    options?: { approximate?: boolean; pending?: boolean; depth?: number | null },
  ) => void;
}

export function createEvalBar(): EvalBarHandle {
  const white = el('div', { class: 'eval-bar-white' });
  const bar = el('div', {
    class: 'eval-bar',
    attrs: { role: 'img', 'aria-label': '局势条' },
  }, [white]);
  const scoreLabel = el('span', {
    class: 'eval-bar-score',
    text: '—',
    attrs: { 'data-testid': 'eval-bar-score', 'aria-hidden': 'true' },
  });
  const element = el('div', { class: 'eval-bar-column' }, [scoreLabel, bar]);

  return {
    element,

    update(scoreCp, scoreMate, flipped, options = {}) {
      const pending = options.pending === true;
      const norm = normFromScore(scoreCp, scoreMate);
      const fraction = whiteFraction(norm);

      white.style.top = flipped ? '0' : 'auto';
      white.style.bottom = flipped ? 'auto' : '0';
      // 估算中保留上一次的填充高度；否则每走一步都会先退回中线再跳回来。
      if (!pending) white.style.height = `${(fraction * 100).toFixed(2)}%`;
      element.dataset.pending = String(pending);

      const unknown = scoreCp === null && scoreMate === null;
      const percent = Math.round(fraction * 100);
      const approximate = !unknown && options.approximate === true;
      const scoreText = unknown ? '—' : compactScore(scoreCp, scoreMate);
      scoreLabel.textContent = pending ? '…' : scoreText;

      const title = pending
        ? '支线快速估算中'
        : approximate
          ? `快速估算（${options.depth ?? '—'} 层）`
          : unknown ? '暂无评分' : '评估';
      bar.title = title;

      bar.setAttribute(
        'aria-label',
        pending
          ? '局势条，正在估算'
          : unknown
            ? '局势条，暂无评分'
            : `局势条，白方占 ${percent}%，${approximate ? '快速估算' : '评分'} ${compactScore(scoreCp, scoreMate)}`,
      );
    },
  };
}
