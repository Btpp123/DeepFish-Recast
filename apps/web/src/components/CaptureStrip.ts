import type { CaptureLedger } from '@deepfish/chess-core';
import type { PieceSymbol } from 'chess.js';

import { el } from '../ui/dom.js';

const GLYPH: Record<PieceSymbol, string> = {
  p: '♟',
  n: '♞',
  b: '♝',
  r: '♜',
  q: '♛',
  k: '♚',
};

export interface CaptureStripHandle {
  element: HTMLElement;
  render: (ledger: CaptureLedger | null) => void;
}

function pieces(list: PieceSymbol[], color: 'w' | 'b'): HTMLElement {
  if (list.length === 0) return el('span', { class: 'capture-empty', text: '—' });
  return el('span', { class: 'capture-pieces' }, list.map((type) => (
    el('span', { class: `capture-piece ${color}`, text: GLYPH[type] ?? '?' })
  )));
}

export function createCaptureStrip(): CaptureStripHandle {
  let whitePieces = el('span', { class: 'capture-pieces' });
  let blackPieces = el('span', { class: 'capture-pieces' });
  const diff = el('span', { class: 'capture-diff', text: '均势' });

  const whiteRow = el('div', { class: 'capture-row' }, [
    el('span', { class: 'capture-label', text: '白吃' }),
    whitePieces,
  ]);
  const blackRow = el('div', { class: 'capture-row' }, [
    el('span', { class: 'capture-label', text: '黑吃' }),
    blackPieces,
  ]);

  const element = el('div', {
    class: 'capture-strip',
    attrs: { 'data-testid': 'capture-ledger' },
  }, [whiteRow, blackRow, diff]);

  function replacePieces(
    current: HTMLElement,
    list: PieceSymbol[],
    color: 'w' | 'b',
  ): HTMLElement {
    const next = pieces(list, color);
    current.replaceWith(next);
    return next;
  }

  return {
    element,

    render(ledger) {
      whitePieces = replacePieces(whitePieces, ledger?.byWhite ?? [], 'b');
      blackPieces = replacePieces(blackPieces, ledger?.byBlack ?? [], 'w');

      const value = ledger?.diff ?? 0;
      if (value > 0) {
        diff.textContent = `白方 +${value}`;
        diff.className = 'capture-diff is-white';
      } else if (value < 0) {
        diff.textContent = `黑方 +${Math.abs(value)}`;
        diff.className = 'capture-diff is-black';
      } else {
        diff.textContent = '均势';
        diff.className = 'capture-diff';
      }
    },
  };
}
