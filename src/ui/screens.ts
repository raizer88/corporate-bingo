import { el } from './dom';

export type ScreenName = 'loading' | 'start' | 'game' | 'error';

export interface ScreenHost {
  /** Contenitore degli overlay (sheet, onboarding, celebrazione, toast). */
  readonly layers: HTMLElement;
  mount(name: ScreenName, element: HTMLElement): void;
  unmount(name: ScreenName): void;
  show(name: ScreenName): void;
}

/**
 * Le schermate sono sezioni sorelle dentro `#app`. Una sola è attiva: così il
 * cross-fade è una classe CSS e non c'è stato duplicato nel DOM.
 */
export function createScreenHost(app: HTMLElement): ScreenHost {
  const layers = el('div', 'layers');
  const sections = new Map<ScreenName, HTMLElement>();
  let active: ScreenName | null = null;
  app.append(layers);

  return {
    layers,
    mount(name: ScreenName, element: HTMLElement): void {
      element.classList.add('screen', `screen--${name}`);
      element.dataset['screen'] = name;
      sections.set(name, element);
      app.insertBefore(element, layers);
    },
    unmount(name: ScreenName): void {
      const node = sections.get(name);
      if (node === undefined) {
        return;
      }
      if (active === name) {
        active = null;
      }
      node.remove();
      sections.delete(name);
    },
    show(name: ScreenName): void {
      if (active === name) {
        return;
      }
      for (const [key, node] of sections) {
        const isActive = key === name;
        node.classList.toggle('is-active', isActive);
        node.setAttribute('aria-hidden', isActive ? 'false' : 'true');
      }
      active = name;
      app.dataset['screen'] = name;
    },
  };
}

export function createLoadingScreen(): HTMLElement {
  const section = el('section');
  section.setAttribute('aria-busy', 'true');
  const spinner = el('div', 'spinner');
  spinner.setAttribute('role', 'status');
  spinner.setAttribute('aria-label', 'Caricamento');
  section.append(spinner);
  return section;
}

export interface DataFailure {
  readonly message: string;
  readonly detail: string;
}

export function createErrorScreen(failure: DataFailure, onRetry: () => void): HTMLElement {
  const section = el('section');
  const panel = el('div', 'error');
  panel.setAttribute('role', 'alert');

  const title = el('h1', 'error__title', 'Le buzzword non sono disponibili.');
  const message = el('p', 'error__message', failure.message);
  const detail = el('p', 'error__detail', failure.detail);
  const retry = el('button', 'btn btn--primary btn--block', 'Riprova');
  retry.type = 'button';
  retry.addEventListener('click', onRetry);

  panel.append(title, message, detail, retry);
  section.append(panel);
  return section;
}
