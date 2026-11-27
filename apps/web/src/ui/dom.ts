type Child = Node | string | null | undefined | false;

export interface ElOptions {
  class?: string;
  text?: string;
  attrs?: Record<string, string>;
  on?: Array<[string, EventListener]>;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options: ElOptions = {},
  children: Child[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);

  if (options.class) node.className = options.class;
  if (options.text !== undefined) node.textContent = options.text;

  for (const [name, value] of Object.entries(options.attrs ?? {})) {
    node.setAttribute(name, value);
  }
  for (const [type, listener] of options.on ?? []) {
    node.addEventListener(type, listener);
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }

  return node;
}

export interface ButtonOptions {
  variant?: 'primary' | 'ghost' | 'quiet';
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
  block?: boolean;
  onClick?: (event: MouseEvent) => void;
}

export function button(label: string, options: ButtonOptions = {}): HTMLButtonElement {
  const classes = ['btn'];
  if (options.variant) classes.push(`btn-${options.variant}`);
  if (options.block) classes.push('btn-block');

  const node = el('button', {
    class: classes.join(' '),
    text: label,
    attrs: {
      type: 'button',
      ...(options.title ? { title: options.title } : {}),
      ...(options.ariaLabel ? { 'aria-label': options.ariaLabel } : {}),
    },
  });

  node.disabled = Boolean(options.disabled);
  if (options.onClick) node.addEventListener('click', options.onClick);

  return node;
}
