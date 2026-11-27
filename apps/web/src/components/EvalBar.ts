import { compactScore, normFromScore, sideOf, whiteFraction } from '@deepfish/chess-core';

import { el } from '../ui/dom.js';

export interface EvalBarHandle {
  element: HTMLElement;
  update: (scoreCp: number | null, scoreMate: number | null, flipped: boolean) => void;
}

export function createEvalBar(): EvalBarHandle {
  const white = el('div', { class: 'eval-bar-white' });
  const label = el('div', { class: 'eval-bar-score', text: '—' });
  const element = el('div', {
    class: 'eval-bar',
    attrs: { 'aria-label': '局势条' },
  }, [white, label]);

  return {
    element,

    update(scoreCp, scoreMate, flipped) {
      const norm = normFromScore(scoreCp, scoreMate);
      const fraction = whiteFraction(norm);

      white.style.top = flipped ? '0' : 'auto';
      white.style.bottom = flipped ? 'auto' : '0';
      white.style.height = `${(fraction * 100).toFixed(2)}%`;

      const unknown = scoreCp === null && scoreMate === null;
      label.textContent = unknown ? '—' : compactScore(scoreCp, scoreMate);
      label.dataset.side = sideOf(scoreCp, scoreMate);
    },
  };
}
