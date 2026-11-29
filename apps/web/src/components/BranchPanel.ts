import type { AppState } from '../app/store.js';
import { button, el } from '../ui/dom.js';

export interface BranchPanelCallbacks {
  onSelect: (index: number) => void;
  onUndo: () => void;
  onClear: () => void;
  onBack: () => void;
  onExport: () => void;
}

export interface BranchPanelHandle {
  element: HTMLElement;
  render: (state: AppState) => void;
}

export function createBranchPanel(callbacks: BranchPanelCallbacks): BranchPanelHandle {
  const title = el('h2', { class: 'panel-title', text: '支线' });
  const meta = el('span', { class: 'panel-meta', text: '' });
  const list = el('div', {
    class: 'branch-moves',
    attrs: { 'data-testid': 'branch-moves' },
  });
  const undo = button('悔棋', { variant: 'quiet', onClick: callbacks.onUndo });
  const clear = button('清空', { variant: 'quiet', onClick: callbacks.onClear });
  const back = button('回主线', { variant: 'quiet', onClick: callbacks.onBack });
  const exportButton = button('导出 PGN', { variant: 'ghost', onClick: callbacks.onExport });
  undo.setAttribute('data-testid', 'branch-undo');
  clear.setAttribute('data-testid', 'branch-clear');
  back.setAttribute('data-testid', 'branch-back');
  exportButton.setAttribute('data-testid', 'branch-export');

  const actions = el('div', { class: 'branch-actions' }, [undo, clear, back, exportButton]);

  const element = el('section', {
    class: 'panel branch-panel',
    attrs: { 'data-testid': 'branch-panel', hidden: 'true' },
  }, [
    el('header', { class: 'panel-head' }, [title, meta]),
    list,
    actions,
  ]);

  return {
    element,

    render(state) {
      const branch = state.branch;
      if (!branch || branch.moves.length === 0) {
        element.hidden = true;
        return;
      }

      element.hidden = false;
      const from = branch.atPly < 0 ? '开局' : `第 ${branch.atPly + 1} 步之后`;
      meta.textContent = `${from}接出 · ${branch.moves.length} 步${state.branchesDirty ? ' · 未导出' : ''}`;

      list.replaceChildren(...branch.moves.map((move, index) => {
        const item = button(`${index + 1}. ${move.san}`, {
          variant: 'quiet',
          onClick: () => callbacks.onSelect(index),
        });
        item.classList.add('branch-move');
        if (state.inBranch && branch.cursor === index) item.classList.add('is-active');
        item.setAttribute('data-testid', `branch-move-${index}`);
        return item;
      }));

      // 没停在具体某一手上时没有可悔的着法。
      undo.disabled = branch.moves.length === 0 || branch.cursor < 0;
      clear.disabled = branch.moves.length === 0;
      back.disabled = !state.inBranch;
      exportButton.disabled = false;
    },
  };
}
