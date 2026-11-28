import type { SettingsState } from '../app/store.js';
import { button, el } from '../ui/dom.js';

export interface SettingsPopoverOptions {
  onChange: (partial: Partial<SettingsState>) => void;
}

export interface SettingsPopoverHandle {
  dialog: HTMLDialogElement;
  open: () => void;
  render: (settings: SettingsState) => void;
}

interface Toggle {
  key: 'showCurve' | 'showEvalBar' | 'showMoveScores' | 'showArrows' | 'branchAutoEval';
  label: string;
  testId: string;
  input: HTMLInputElement;
}

const TOGGLE_DEFS = [
  { key: 'showCurve', label: '评估曲线', testId: 'setting-curve' },
  { key: 'showEvalBar', label: '局势条', testId: 'setting-eval-bar' },
  { key: 'showMoveScores', label: '着法评分', testId: 'setting-move-scores' },
  { key: 'showArrows', label: '引擎箭头', testId: 'setting-arrows' },
  { key: 'branchAutoEval', label: '支线自动估算', testId: 'setting-branch-auto-eval' },
] as const;

export function createSettingsPopover(
  options: SettingsPopoverOptions,
): SettingsPopoverHandle {
  const toggles: Toggle[] = TOGGLE_DEFS.map((def) => ({
    ...def,
    input: el('input', {
      attrs: {
        type: 'checkbox',
        id: `setting-${def.key}`,
        'data-testid': def.testId,
      },
    }),
  }));

  const depth = el('select', {
    class: 'settings-select',
    attrs: { id: 'setting-depth', 'data-testid': 'setting-depth' },
  }, [8, 10, 12, 14, 16, 18].map((value) => el('option', {
    text: `${value} 层`,
    attrs: { value: String(value) },
  })));

  const rows = toggles.map((toggle) => el('label', { class: 'settings-row' }, [
    toggle.input,
    el('span', { text: toggle.label }),
  ]));

  const close = button('关闭', { variant: 'ghost', onClick: () => dialog.close() });

  const dialog = el('dialog', {
    class: 'sheet settings-sheet',
    attrs: { 'aria-labelledby': 'settings-title', 'data-testid': 'settings-sheet' },
  }, [
    el('div', { class: 'sheet-head' }, [
      el('div', {}, [
        el('p', { class: 'eyebrow', text: '显示' }),
        el('h2', { class: 'sheet-title', text: '设置', attrs: { id: 'settings-title' } }),
      ]),
      close,
    ]),
    el('div', { class: 'sheet-body' }, [
      ...rows,
      el('label', { class: 'settings-row settings-depth' }, [
        el('span', { text: '整局扫描深度' }),
        depth,
      ]),
      el('p', {
        class: 'sheet-note',
        text: '设置只影响显示与后续扫描，不会改动已经算出的结果。',
      }),
    ]),
    el('div', { class: 'sheet-foot' }, [close]),
  ]);

  function emit(): void {
    const partial: Partial<SettingsState> = {
      scanDepth: Number(depth.value),
    };
    for (const toggle of toggles) partial[toggle.key] = toggle.input.checked;
    options.onChange(partial);
  }

  for (const toggle of toggles) toggle.input.addEventListener('change', emit);
  depth.addEventListener('change', emit);

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  return {
    dialog,
    open() {
      if (!dialog.open) dialog.showModal();
    },
    render(settings) {
      for (const toggle of toggles) toggle.input.checked = settings[toggle.key];
      depth.value = String(settings.scanDepth);
    },
  };
}
