import { button, el } from '../ui/dom.js';

export interface ConfirmAction {
  label: string;
  variant?: 'primary' | 'ghost' | 'quiet';
  onSelect: () => void;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  actions: ConfirmAction[];
}

export interface ConfirmDialogHandle {
  dialog: HTMLDialogElement;
  open: (options: ConfirmOptions) => void;
}

export function createConfirmDialog(): ConfirmDialogHandle {
  const title = el('h2', {
    class: 'sheet-title',
    attrs: { id: 'confirm-title' },
  });
  const message = el('p', { class: 'empty-copy', attrs: { 'data-testid': 'confirm-message' } });
  const foot = el('div', { class: 'sheet-foot' });

  const dialog = el('dialog', {
    class: 'sheet confirm-sheet',
    attrs: { 'aria-labelledby': 'confirm-title', 'data-testid': 'confirm-sheet' },
  }, [
    el('div', { class: 'sheet-head' }, [
      el('div', {}, [
        el('p', { class: 'eyebrow', text: '确认' }),
        title,
      ]),
    ]),
    el('div', { class: 'sheet-body' }, [message]),
    foot,
  ]);

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  return {
    dialog,
    open(options) {
      title.textContent = options.title;
      message.textContent = options.message;
      foot.replaceChildren(...options.actions.map((action) => button(action.label, {
        variant: action.variant ?? 'ghost',
        onClick: () => {
          dialog.close();
          action.onSelect();
        },
      })));
      if (!dialog.open) dialog.showModal();
    },
  };
}
