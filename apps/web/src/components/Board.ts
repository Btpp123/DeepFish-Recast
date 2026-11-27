import { squareToRowCol } from '@deepfish/chess-core';
import type { TimelineFrame } from '@deepfish/chess-core';

import { el } from '../ui/dom.js';

const FILES = 'abcdefgh';
const SVG_NS = 'http://www.w3.org/2000/svg';
const GLYPH: Record<string, string> = {
  p: '♟',
  n: '♞',
  b: '♝',
  r: '♜',
  q: '♛',
  k: '♚',
};

export interface BoardArrow {
  from: string;
  to: string;
  tone: 'best' | 'alt';
}

export interface BoardShowOptions {
  flipped: boolean;
  animate?: boolean;
  from?: string | null;
  to?: string | null;
  arrows?: BoardArrow[];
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
  const arrowsLayer = document.createElementNS(SVG_NS, 'svg');
  arrowsLayer.setAttribute('class', 'board-arrows');
  arrowsLayer.setAttribute('viewBox', '0 0 8 8');
  arrowsLayer.setAttribute('preserveAspectRatio', 'none');
  arrowsLayer.setAttribute('aria-hidden', 'true');
  arrowsLayer.setAttribute('data-testid', 'board-arrows');
  element.append(squaresLayer, piecesLayer, arrowsLayer);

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

  function svgNode<K extends keyof SVGElementTagNameMap>(
    tag: K,
    attrs: Record<string, string>,
  ): SVGElementTagNameMap[K] {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    return node;
  }

  function drawArrows(arrows: BoardArrow[]): void {
    arrowsLayer.replaceChildren();

    for (const arrow of arrows) {
      const from = squareToRowCol(arrow.from, flipped);
      const to = squareToRowCol(arrow.to, flipped);
      const x1 = from.col + 0.5;
      const y1 = from.row + 0.5;
      const x2 = to.col + 0.5;
      const y2 = to.row + 0.5;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const length = Math.hypot(dx, dy);
      if (length < 0.2) continue;

      const ux = dx / length;
      const uy = dy / length;
      const head = 0.34;
      const endX = x2 - ux * head;
      const endY = y2 - uy * head;
      const wing = 0.17;
      const px = -uy;
      const py = ux;

      const group = svgNode('g', { class: `arrow arrow-${arrow.tone}` });
      group.append(svgNode('line', {
        x1: String(x1),
        y1: String(y1),
        x2: String(endX),
        y2: String(endY),
      }));
      group.append(svgNode('polygon', {
        points: [
          `${x2},${y2}`,
          `${endX + px * wing},${endY + py * wing}`,
          `${endX - px * wing},${endY - py * wing}`,
        ].join(' '),
      }));
      arrowsLayer.append(group);
    }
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

      drawArrows(options.arrows ?? []);

      element.setAttribute(
        'aria-label',
        frame.length > 0 ? `棋盘，${frame.length} 枚棋子` : '空棋盘',
      );
    },

    reset() {
      for (const wrapper of pieceEls.values()) wrapper.remove();
      pieceEls.clear();
      clearHighlights();
      arrowsLayer.replaceChildren();
      element.setAttribute('aria-label', '空棋盘');
    },
  };
}
