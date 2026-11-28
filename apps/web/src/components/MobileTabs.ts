import type { AppState, MobileTab } from '../app/store.js';
import { el } from '../ui/dom.js';

const TABS: Array<{ id: MobileTab; label: string }> = [
  { id: 'inspector', label: '此刻' },
  { id: 'moves', label: '着法' },
  { id: 'curve', label: '曲线' },
];

export interface MobileTabsHandle {
  element: HTMLElement;
  render: (state: AppState) => void;
}

export function createMobileTabs(onSelect: (tab: MobileTab) => void): MobileTabsHandle {
  const buttons = TABS.map((tab) => {
    const button = el('button', {
      class: 'mobile-tab',
      text: tab.label,
      attrs: {
        type: 'button',
        'data-testid': `mobile-tab-${tab.id}`,
      },
    });
    button.addEventListener('click', () => onSelect(tab.id));
    return button;
  });

  const element = el('nav', {
    class: 'mobile-tabs',
    attrs: { 'aria-label': '窄屏面板切换', 'data-testid': 'mobile-tabs' },
  }, buttons);

  return {
    element,
    render(state) {
      TABS.forEach((tab, index) => {
        const button = buttons[index];
        if (!button) return;
        const active = state.mobileTab === tab.id;
        button.classList.toggle('is-active', active);
        if (active) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
      });
    },
  };
}
