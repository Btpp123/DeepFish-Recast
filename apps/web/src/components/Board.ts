import { squareToRowCol } from '@deepfish/chess-core';
import type { TimelineFrame } from '@deepfish/chess-core';

import { el } from '../ui/dom.js';

const FILES = 'abcdefgh';
const GLYPH: Record<string, string> = {
  p: '♟',
  n: '♞',
  b: '♝',
  r: '♜',
  q: '♛',
  k: '♚',
};

export interface BoardShowOptions {
  flipped: boolean;
  animate?: boolean;
  from?: string | null;
  to?: string | null;
}

export interface BoardHandle {
  element: HTMLElement;
  show: (frame: TimelineFrame, options: BoardShowOptions) => void;
  reset: () => void;
}

function squareAt(row: number, col: number, flipped: boolean): string {
  const realRow = flipped ? 7 - row : row;
  const realCol = flipped ? 7 - col : col;
  return `${FILES.charAt(realCol)}${8 - realRow}`;
}

export function createBoard(): BoardHandle {
  const element = el('div', {
    class: 'board',
    attrs: { role: 'img', 'aria-label': '棋盘' },
  });
  const squaresLayer = el('div', { class: 'board-squares', attrs: { 'aria-hidden': 'true' } });
  const piecesLayer = el('div', { class: 'board-pieces', attrs: { 'aria-hidden': 'true' } });
  element.append(squaresLayer, piecesLayer);

  const squareEls = new Map<string, HTMLElement>();
  const pieceEls = new Map<number, HTMLElement>();
  let flipped = false;

  function buildSquares(): void {
    squaresLayer.replaceChildren();
    squareEls.clear();

    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const square = squareAt(row, col, flipped);
        const squareEl = el('div', {
          class: `sq ${(row + col) % 2 === 0 ? 'light' : 'dark'}`,
          attrs: { 'data-square': square },
        });

        if (col === 0) {
          squareEl.append(el('span', { class: 'coord coord-rank', text: square.charAt(1) }));
        }
        if (row === 7) {
          squareEl.append(el('span', { class: 'coord coord-file', text: square.charAt(0) }));
        }

        squaresLayer.append(squareEl);
        squareEls.set(square, squareEl);
      }
    }
  }

  function setAnimation(enabled: boolean): void {
    const isOff = piecesLayer.classList.contains('no-anim');
    if (enabled && isOff) {
      piecesLayer.classList.remove('no-anim');
      void piecesLayer.offsetWidth;
    } else if (!enabled && !isOff) {
      piecesLayer.classList.add('no-anim');
      void piecesLayer.offsetWidth;
    }
  }

  function place(wrapper: HTMLElement, square: string): void {
    const { row, col } = squareToRowCol(square, flipped);
    wrapper.style.transform = `translate(${col * 100}%, ${row * 100}%)`;
  }

  function createPiece(piece: TimelineFrame[number]): HTMLElement {
    const wrapper = el('div', {
      class: 'piece-wrap',
      attrs: { 'data-piece-id': String(piece.id) },
    });
    wrapper.append(el('span', {
      class: `piece ${piece.color}`,
      text: GLYPH[piece.type] ?? '?',
    }));
    place(wrapper, piece.square);
    return wrapper;
  }

  function clearHighlights(): void {
    for (const squareEl of squareEls.values()) squareEl.classList.remove('last-move');
  }

  buildSquares();

  return {
    element,

    show(frame, options) {
      const flipChanged = options.flipped !== flipped;
      if (flipChanged) {
        flipped = options.flipped;
        buildSquares();
      }

      const animate = Boolean(options.animate) && !flipChanged;
      setAnimation(animate);

      clearHighlights();
      if (options.from) squareEls.get(options.from)?.classList.add('last-move');
      if (options.to) squareEls.get(options.to)?.classList.add('last-move');

      const alive = new Set<number>();

      for (const piece of frame) {
        alive.add(piece.id);
        let wrapper = pieceEls.get(piece.id);
        const isNew = !wrapper;

        if (!wrapper) {
          wrapper = createPiece(piece);
          pieceEls.set(piece.id, wrapper);
        }

        wrapper.dataset.square = piece.square;
        wrapper.dataset.color = piece.color;
        wrapper.dataset.type = piece.type;

        const glyph = wrapper.firstElementChild;
        if (glyph instanceof HTMLElement) {
          glyph.className = `piece ${piece.color}`;
          glyph.textContent = GLYPH[piece.type] ?? '?';
        }
        place(wrapper, piece.square);

        if (isNew) piecesLayer.append(wrapper);
      }

      for (const [id, wrapper] of pieceEls) {
        if (alive.has(id)) continue;
        pieceEls.delete(id);
        wrapper.classList.add('gone');
        if (animate) setTimeout(() => wrapper.remove(), 200);
        else wrapper.remove();
      }

      element.setAttribute(
        'aria-label',
        frame.length > 0 ? `棋盘，${frame.length} 枚棋子` : '空棋盘',
      );
    },

    reset() {
      for (const wrapper of pieceEls.values()) wrapper.remove();
      pieceEls.clear();
      clearHighlights();
      element.setAttribute('aria-label', '空棋盘');
    },
  };
}
