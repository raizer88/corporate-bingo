import { el } from './dom';

export interface StartScreenOptions {
  readonly onStart: () => void;
  readonly onOpenCode: () => void;
}

export function createStartScreen(options: StartScreenOptions): HTMLElement {
  const section = el('section');
  section.setAttribute('aria-labelledby', 'start-title');

  const content = el('div', 'start');
  const plate = el('div', 'start__plate');
  const title = el('h1', 'start__title', 'CORPORATE BINGO');
  title.id = 'start-title';
  plate.append(title);

  const subtitle = el('p', 'start__subtitle', 'La plenaria è lunga. La griglia è 5×5.');
  const micro = el(
    'p',
    'start__micro',
    'Tocca le buzzword che senti. Cinque di fila e hai fatto bingo.',
  );

  const actions = el('div', 'start__actions');
  const start = el('button', 'btn btn--primary', 'Inizia');
  start.type = 'button';
  start.addEventListener('click', options.onStart);

  const code = el('button', 'btn btn--ghost', 'Ho un codice');
  code.type = 'button';
  code.setAttribute('aria-haspopup', 'dialog');
  code.addEventListener('click', options.onOpenCode);

  actions.append(start, code);

  const footer = el('p', 'start__footer', 'Edizione 2026');

  content.append(plate, subtitle, micro, actions, footer);
  section.append(content);
  return section;
}
