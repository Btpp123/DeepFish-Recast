import { annotationScoreText, groupMoves, QUALITY_LABEL } from '@deepfish/chess-core';
import type { GameDoc, MoveNode } from '@deepfish/contracts';

import type { Phase } from '../app/store.js';
import { el } from '../ui/dom.js';

export interface MoveListHandle {
  element: HTMLElement;
  render: (game: GameDoc | null, cursor: number, phase: Phase) => void;
  reset: () => void;
}

function annotationBadge(move: MoveNode): HTMLElement | null {
  const annotation = move.annotation;
  const parts: HTMLElement[] = [];

  if (annotation.suffix) {
    parts.push(el('span', { class: 'move-suffix', text: annotation.suffix }));
  }

  const score = annotationScoreText(annotation);
  if (score) parts.push(el('span', { class: 'move-eval', text: score }));

  if (annotation.quality) {
    parts.push(el('span', {
      class: `move-quality q-${annotation.quality}`,
      text: QUALITY_LABEL[annotation.quality],
    }));
  }

  if (parts.length === 0) return null;
  return el('span', { class: 'move-annot' }, parts);
}

export function createMoveList(onSelect: (index: number) => void): MoveListHandle {
  const meta = el('span', { class: 'panel-meta', text: '主线' });
  const scroll = el('div', { class: 'moves-scroll', attrs: { 'data-testid': 'moves-scroll' } });
  const element = el('section', {
    class: 'panel moves-panel',
    attrs: { 'data-testid': 'moves-panel' },
  }, [
    el('header', { class: 'panel-head' }, [
      el('h2', { class: 'panel-title', text: '着法' }),
      meta,
    ]),
    scroll,
  ]);

  let lastGame: GameDoc | null = null;

  function moveCell(entry: { index: number; move: MoveNode } | null): HTMLElement {
    const cell = el('td', { class: 'move-slot' });
    if (!entry) {
      cell.append(el('span', { class: 'move-empty', text: '·' }));
      return cell;
    }

    const button = el('button', {
      class: 'move-btn',
      attrs: {
        type: 'button',
        'data-index': String(entry.index),
        'data-testid': `move-${entry.index}`,
      },
    }, [
      el('span', { class: 'move-san', text: entry.move.san }),
      annotationBadge(entry.move),
    ]);

    button.addEventListener('click', () => onSelect(entry.index));
    cell.append(button);
    return cell;
  }

  function buildTable(game: GameDoc): HTMLElement {
    const body = el('tbody');

    for (const row of groupMoves(game.startFen, game.moves)) {
      body.append(el('tr', {}, [
        el('td', { class: 'move-no', text: `${row.number}.` }),
        moveCell(row.white),
        moveCell(row.black),
      ]));
    }

    return el('table', { class: 'moves-table' }, [
      el('thead', {}, [
        el('tr', {}, [
          el('th', { text: '#' }),
          el('th', { text: '白' }),
          el('th', { text: '黑' }),
        ]),
      ]),
      body,
    ]);
  }

  function keepActiveVisible(button: HTMLButtonElement): void {
    const row = button.closest('tr');
    if (!row) return;

    const rowTop = row.offsetTop;
    const rowBottom = rowTop + row.offsetHeight;
    const viewTop = scroll.scrollTop;
    const viewBottom = viewTop + scroll.clientHeight;

    if (rowTop < viewTop) scroll.scrollTop = Math.max(0, rowTop - 8);
    else if (rowBottom > viewBottom) scroll.scrollTop = rowBottom - scroll.clientHeight + 8;
  }

  function updateActive(cursor: number): void {
    const buttons = scroll.querySelectorAll<HTMLButtonElement>('.move-btn');
    buttons.forEach((button) => {
      const active = Number(button.dataset.index) === cursor;
      button.classList.toggle('is-active', active);
      if (active) keepActiveVisible(button);
    });
  }

  function showEmpty(phase: Phase): void {
    const title = phase === 'error' ? '载入失败' : '还没有着法';
    const copy = phase === 'error'
      ? '检查导入面板里的错误提示，修正 PGN 后重试。'
      : '载入棋谱后，这里会按回合列出每一步。';
    scroll.replaceChildren(el('div', { class: 'empty-block' }, [
      el('p', { class: 'empty-title', text: title }),
      el('p', { class: 'empty-copy', text: copy }),
    ]));
  }

  function showSkeleton(): void {
    const rows = Array.from({ length: 9 }, () => el('div', { class: 'skeleton-row' }));
    scroll.replaceChildren(el('div', { class: 'move-skeleton' }, rows));
  }

  return {
    element,

    render(game, cursor, phase) {
      if (!game) {
        lastGame = null;
        meta.textContent = '主线';
        if (phase === 'loading') showSkeleton();
        else showEmpty(phase);
        return;
      }

      if (lastGame !== game) {
        scroll.replaceChildren(buildTable(game));
        lastGame = game;
      }

      meta.textContent = `主线 · ${game.moves.length} 步`;
      updateActive(cursor);
    },

    reset() {
      lastGame = null;
      scroll.replaceChildren();
    },
  };
}
