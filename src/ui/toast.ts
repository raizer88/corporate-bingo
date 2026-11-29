import { el } from './dom';

export interface Toast {
  show(message: string): void;
}

/** Toast unico, in basso, con `role="status"` come richiesto. */
export function createToast(host: HTMLElement): Toast {
  const node = el('div', 'toast');
  node.setAttribute('role', 'status');
  node.setAttribute('aria-live', 'polite');
  host.append(node);

  let timer = 0;

  return {
    show(message: string): void {
      node.textContent = message;
      node.classList.add('is-visible');
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        node.classList.remove('is-visible');
      }, 1600);
    },
  };
}
