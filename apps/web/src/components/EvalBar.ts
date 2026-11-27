import { compactScore, normFromScore, whiteFraction } from '@deepfish/chess-core';

import { el } from '../ui/dom.js';

export interface EvalBarHandle {
  element: HTMLElement;
  update: (scoreCp: number | null, scoreMate: number | null, flipped: boolean) => void;
}

export function createEvalBar(): EvalBarHandle {
  const white = el('div', { class: 'eval-bar-white' });
  const element = el('div', {
    class: 'eval-bar',
    attrs: { role: 'img', 'aria-label': '局势条' },
  }, [white]);

  return {
    element,

    update(scoreCp, scoreMate, flipped) {
      const norm = normFromScore(scoreCp, scoreMate);
      const fraction = whiteFraction(norm);

      white.style.top = flipped ? '0' : 'auto';
      white.style.bottom = flipped ? 'auto' : '0';
      white.style.height = `${(fraction * 100).toFixed(2)}%`;

      const unknown = scoreCp === null && scoreMate === null;
      const percent = Math.round(fraction * 100);
      element.setAttribute(
        'aria-label',
        unknown
          ? '局势条，暂无评分'
          : `局势条，白方占 ${percent}%，评分 ${compactScore(scoreCp, scoreMate)}`,
      );
    },
  };
}
