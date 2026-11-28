import { button, el } from './dom.js';
import { SAMPLES } from './samples.js';

export interface ImportSheetOptions {
  onSubmit: (text: string) => Promise<boolean>;
}

export interface ImportSheet {
  dialog: HTMLDialogElement;
  open: () => void;
  close: () => void;
  setBusy: (busy: boolean) => void;
  setError: (message: string | null) => void;
}

export function createImportSheet(options: ImportSheetOptions): ImportSheet {
  const textarea = el('textarea', {
    attrs: {
      id: 'pgn-input',
      rows: '8',
      spellcheck: 'false',
      'data-testid': 'pgn-input',
      placeholder: '把 PGN 棋谱粘贴到这里，例如：\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6',
    },
  });

  const errorLine = el('p', {
    class: 'form-error',
    attrs: { 'data-testid': 'import-error', 'aria-live': 'polite' },
  });
  errorLine.hidden = true;

  const loadButton = button('载入棋谱', {
    variant: 'primary',
    onClick: () => void submit(),
  });
  loadButton.setAttribute('data-testid', 'import-submit');

  const closeButton = button('关闭', { variant: 'quiet', onClick: () => dialog.close() });
  closeButton.setAttribute('data-testid', 'import-close');

  const fileInput = el('input', {
    attrs: {
      type: 'file',
      accept: '.pgn,.txt,text/plain',
      'data-testid': 'import-file',
    },
  });
  fileInput.hidden = true;

  async function readFile(file: File): Promise<void> {
    try {
      textarea.value = await file.text();
      setError(null);
      textarea.focus();
    } catch {
      setError('这个文件读不出来，换一个 .pgn 文件试试。');
    }
  }

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) void readFile(file);
    fileInput.value = '';
  });

  const fileButton = button('选择文件', {
    variant: 'ghost',
    onClick: () => fileInput.click(),
  });
  fileButton.setAttribute('data-testid', 'import-file-button');

  const dropText = el('p', {
    class: 'drop-hint',
    attrs: { 'data-testid': 'import-drop' },
    text: '也可以把 .pgn 文件拖到这里。',
  });

  const dropZone = el('div', { class: 'drop-zone' }, [textarea, dropText]);

  dropZone.addEventListener('dragover', (event) => {
    event.preventDefault();
    dropZone.classList.add('is-dragging');
  });
  dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('is-dragging');
  });
  dropZone.addEventListener('drop', (event) => {
    event.preventDefault();
    dropZone.classList.remove('is-dragging');
    const file = event.dataTransfer?.files?.[0];
    if (file) void readFile(file);
  });

  const samples = el('div', { class: 'sample-row' }, SAMPLES.map((sample) => {
    const sampleButton = button(sample.name, {
      variant: 'ghost',
      onClick: () => {
        textarea.value = sample.pgn;
        setError(null);
        textarea.focus();
      },
    });
    sampleButton.setAttribute('data-testid', `sample-${sample.id}`);
    return sampleButton;
  }));

  const dialog = el('dialog', {
    class: 'sheet',
    attrs: { 'aria-labelledby': 'import-title', 'data-testid': 'import-sheet' },
  }, [
    el('div', { class: 'sheet-head' }, [
      el('div', {}, [
        el('p', { class: 'eyebrow', text: '导入' }),
        el('h2', { class: 'sheet-title', text: '载入棋谱', attrs: { id: 'import-title' } }),
      ]),
      closeButton,
    ]),
    el('div', { class: 'sheet-body' }, [
      dropZone,
      fileInput,
      el('div', { class: 'import-file-row' }, [fileButton]),
      el('div', {}, [
        el('p', { class: 'field-label', text: '或者试试样例' }),
        samples,
      ]),
      errorLine,
      el('p', {
        class: 'sheet-note',
        text: 'PGN 在浏览器本地解析，不上传服务器。',
      }),
    ]),
    el('div', { class: 'sheet-foot' }, [
      button('取消', { variant: 'ghost', onClick: () => dialog.close() }),
      loadButton,
    ]),
  ]);

  let busy = false;

  function setError(message: string | null): void {
    errorLine.textContent = message ?? '';
    errorLine.hidden = !message;
  }

  function setBusy(nextBusy: boolean): void {
    busy = nextBusy;
    loadButton.disabled = busy;
    loadButton.textContent = busy ? '正在解析…' : '载入棋谱';
    textarea.disabled = busy;
    fileButton.disabled = busy;
    for (const buttonEl of samples.querySelectorAll('button')) buttonEl.disabled = busy;
  }

  async function submit(): Promise<void> {
    if (busy) return;
    setBusy(true);
    setError(null);

    try {
      const ok = await options.onSubmit(textarea.value);
      if (ok) dialog.close();
    } catch (error) {
      setError(error instanceof Error ? error.message : '载入失败，请重试');
    } finally {
      setBusy(false);
    }
  }

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  return {
    dialog,
    open() {
      setError(null);
      if (!dialog.open) dialog.showModal();
      textarea.focus();
    },
    close() {
      dialog.close();
    },
    setBusy,
    setError,
  };
}
