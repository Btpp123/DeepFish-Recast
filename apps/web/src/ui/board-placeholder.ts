import { button, el } from './dom.js';

const FILES = 'abcdefgh';

export function createBoardPlaceholder(onImport: () => void): HTMLElement {
  const squares: HTMLDivElement[] = [];

  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const square = el('div', {
        class: `sq ${(row + col) % 2 === 0 ? 'light' : 'dark'}`,
      });

      if (col === 0) {
        square.append(el('span', { class: 'coord coord-rank', text: String(8 - row) }));
      }
      if (row === 7) {
        square.append(el('span', { class: 'coord coord-file', text: FILES[col] ?? '' }));
      }

      squares.push(square);
    }
  }

  const board = el('div', {
    class: 'board',
    attrs: { 'aria-hidden': 'true' },
  }, squares);

  const overlay = el('div', { class: 'board-empty' }, [
    el('p', { class: 'eyebrow', text: '还没有棋谱' }),
    el('h2', { class: 'empty-title', text: '从一盘棋开始' }),
    el('p', { class: 'empty-copy', text: '粘贴 PGN，或先试试内置样例。' }),
    button('载入棋谱', { variant: 'primary', onClick: onImport }),
  ]);

  const wrap = el('div', { class: 'board-wrap' }, [board, overlay]);
  const bar = el('div', {
    class: 'eval-bar',
    attrs: { 'aria-hidden': 'true' },
  });

  return el('div', { class: 'board-row' }, [bar, wrap]);
}
