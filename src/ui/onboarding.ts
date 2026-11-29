import { el, trapTabKey } from './dom';

const SLIDES: readonly string[] = [
  'Tocca ogni buzzword che senti durante gli speech.',
  'Cinque di fila, in orizzontale, verticale o diagonale: BINGO.',
  'Il codice in alto salva carta e caselle. Incollalo su un altro telefono e ritrovi tutto.',
];

export interface OnboardingOptions {
  readonly onComplete: () => void;
}

export interface Onboarding {
  readonly element: HTMLElement;
  open(): void;
  close(): void;
}

/** Tre slide, sfondo blur sulla start screen, swipe o tap. */
export function createOnboarding(options: OnboardingOptions): Onboarding {
  const overlay = el('div', 'overlay overlay--onboarding');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'onboarding-text');

  const panel = el('div', 'onboarding');

  const skip = el('button', 'onboarding__skip', 'Salta');
  skip.type = 'button';

  const stage = el('div', 'onboarding__stage');
  const text = el('p', 'onboarding__text', SLIDES[0] ?? '');
  text.id = 'onboarding-text';
  text.setAttribute('aria-live', 'polite');
  stage.append(text);

  const dots = el('div', 'onboarding__dots');
  dots.setAttribute('aria-hidden', 'true');
  const dotNodes = SLIDES.map(() => {
    const dot = el('span');
    dots.append(dot);
    return dot;
  });

  const next = el('button', 'btn btn--primary onboarding__next', 'Avanti');
  next.type = 'button';

  panel.append(skip, stage, dots, next);
  overlay.append(panel);

  let index = 0;
  let isOpen = false;

  const render = (): void => {
    text.textContent = SLIDES[index] ?? '';
    dotNodes.forEach((dot, dotIndex) => {
      dot.classList.toggle('is-on', dotIndex === index);
    });
    next.textContent = index === SLIDES.length - 1 ? 'Si comincia' : 'Avanti';
  };

  const close = (): void => {
    if (!isOpen) {
      return;
    }
    isOpen = false;
    overlay.classList.remove('is-open');
  };

  const finish = (): void => {
    close();
    options.onComplete();
  };

  const advance = (): void => {
    if (index >= SLIDES.length - 1) {
      finish();
      return;
    }
    index += 1;
    render();
  };

  const previous = (): void => {
    if (index === 0) {
      return;
    }
    index -= 1;
    render();
  };

  const open = (): void => {
    if (isOpen) {
      return;
    }
    isOpen = true;
    index = 0;
    render();
    overlay.classList.add('is-open');
    next.focus({ preventScroll: true });
  };

  skip.addEventListener('click', finish);
  next.addEventListener('click', advance);

  let startX = 0;
  let startY = 0;
  let tracking = false;

  stage.addEventListener('pointerdown', (event) => {
    tracking = true;
    startX = event.clientX;
    startY = event.clientY;
  });

  stage.addEventListener('pointerup', (event) => {
    if (!tracking) {
      return;
    }
    tracking = false;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12) {
      advance();
      return;
    }
    if (Math.abs(dx) > 30 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) {
        advance();
      } else {
        previous();
      }
    }
  });

  overlay.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      advance();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      previous();
    } else {
      trapTabKey(panel, event);
    }
  });

  return { element: overlay, open, close };
}
