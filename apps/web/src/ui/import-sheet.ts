import { button, el } from './dom.js';
import { SAMPLES } from './samples.js';

export interface ImportSheet {
  dialog: HTMLDialogElement;
  open: () => void;
}

export function createImportSheet(): ImportSheet {
  const textarea = el('textarea', {
    attrs: {
      id: 'pgn-input',
      rows: '6',
      spellcheck: 'false',
      placeholder: '把 PGN 棋谱粘贴到这里，例如：\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6',
    },
  });

  const samples = el('div', { class: 'sample-row' }, SAMPLES.map((sample) => (
    button(sample.name, {
      variant: 'ghost',
      onClick: () => {
        textarea.value = sample.pgn;
        textarea.focus();
      },
    })
  )));

  const dialog = el('dialog', {
    class: 'sheet',
    attrs: { 'aria-labelledby': 'import-title' },
  }, [
    el('div', { class: 'sheet-head' }, [
      el('div', {}, [
        el('p', { class: 'eyebrow', text: '导入' }),
        el('h2', { class: 'sheet-title', text: '载入棋谱', attrs: { id: 'import-title' } }),
      ]),
      button('关闭', { variant: 'quiet', onClick: () => dialog.close() }),
    ]),
    el('div', { class: 'sheet-body' }, [
      textarea,
      el('div', {}, [
        el('p', { class: 'field-label', text: '或者试试样例' }),
        samples,
      ]),
      el('p', {
        class: 'sheet-note',
        text: '当前是阶段 1 界面骨架：解析与载入会在后续阶段接入。',
      }),
    ]),
    el('div', { class: 'sheet-foot' }, [
      button('取消', { variant: 'ghost', onClick: () => dialog.close() }),
      button('载入棋谱', {
        variant: 'primary',
        disabled: true,
        title: '解析器尚未接入',
      }),
    ]),
  ]);

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  return {
    dialog,
    open: () => {
      if (!dialog.open) dialog.showModal();
      textarea.focus();
    },
  };
}
