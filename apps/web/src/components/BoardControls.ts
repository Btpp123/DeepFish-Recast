import { button, el } from '../ui/dom.js';

export interface BoardControlsCallbacks {
  onFirst: () => void;
  onPrev: () => void;
  onNext: () => void;
  onLast: () => void;
  onFlip: () => void;
}

export interface BoardControlsHandle {
  element: HTMLElement;
  render: (options: {
    hasGame: boolean;
    cursor: number;
    total: number;
    flip: boolean;
    status: string;
    counter: string;
  }) => void;
}

export function createBoardControls(callbacks: BoardControlsCallbacks): BoardControlsHandle {
  const first = button('开局', { variant: 'ghost', onClick: callbacks.onFirst });
  const prev = button('上一步', { variant: 'ghost', onClick: callbacks.onPrev });
  const next = button('下一步', { variant: 'ghost', onClick: callbacks.onNext });
  const last = button('结尾', { variant: 'ghost', onClick: callbacks.onLast });

  const status = el('span', { class: 'status-text', text: '未载入棋谱' });
  const counter = el('span', { class: 'move-counter', text: '共 0 步' });
  const flip = button('翻转', {
    variant: 'quiet',
    onClick: callbacks.onFlip,
    title: '翻转棋盘（键盘 F）',
  });
  flip.classList.add('flip-btn');

  const transport = el('div', {
    class: 'transport',
    attrs: { 'aria-label': '复盘翻页' },
  }, [first, prev, next, last]);

  const statusRow = el('div', { class: 'board-status' }, [
    el('span', { class: 'status-main', attrs: { 'aria-live': 'polite' } }, [status]),
    el('span', { class: 'status-side' }, [counter, flip]),
  ]);

  return {
    element: el('div', { class: 'board-controls', attrs: { 'data-testid': 'board-controls' } }, [
      transport,
      statusRow,
    ]),

    render(options) {
      first.disabled = !options.hasGame || options.cursor < 0;
      prev.disabled = !options.hasGame || options.cursor < 0;
      next.disabled = !options.hasGame || options.cursor >= options.total - 1;
      last.disabled = !options.hasGame || options.cursor >= options.total - 1;
      flip.disabled = !options.hasGame;
      flip.setAttribute('aria-pressed', String(options.flip));

      status.textContent = options.status;
      counter.textContent = options.counter;
    },
  };
}
