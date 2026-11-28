import { button, el } from './dom.js';

export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

export interface PromotionDialogHandle {
  dialog: HTMLDialogElement;
  ask: () => Promise<PromotionPiece | null>;
}

const CHOICES: Array<{ piece: PromotionPiece; label: string }> = [
  { piece: 'q', label: '后' },
  { piece: 'r', label: '车' },
  { piece: 'b', label: '象' },
  { piece: 'n', label: '马' },
];

export function createPromotionDialog(): PromotionDialogHandle {
  let settle: ((choice: PromotionPiece | null) => void) | null = null;

  function finish(choice: PromotionPiece | null): void {
    const callback = settle;
    settle = null;
    if (dialog.open) dialog.close();
    callback?.(choice);
  }

  const dialog = el('dialog', {
    class: 'sheet promotion-sheet',
    attrs: { 'aria-labelledby': 'promotion-title', 'data-testid': 'promotion-sheet' },
  }, [
    el('div', { class: 'sheet-head' }, [
      el('div', {}, [
        el('p', { class: 'eyebrow', text: '升变' }),
        el('h2', { class: 'sheet-title', text: '升变成什么？', attrs: { id: 'promotion-title' } }),
      ]),
    ]),
    el('div', { class: 'sheet-body promotion-choices' }, CHOICES.map((choice) => {
      const option = button(choice.label, {
        variant: choice.piece === 'q' ? 'primary' : 'ghost',
        onClick: () => finish(choice.piece),
      });
      option.setAttribute('data-testid', `promotion-${choice.piece}`);
      return option;
    })),
    el('div', { class: 'sheet-foot' }, [
      button('取消', { variant: 'quiet', onClick: () => finish(null) }),
    ]),
  ]);

  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    finish(null);
  });

  return {
    dialog,
    ask() {
      return new Promise<PromotionPiece | null>((resolve) => {
        settle = resolve;
        if (!dialog.open) dialog.showModal();
      });
    },
  };
}
