import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/board.css';
import './styles/motion.css';

import { registerSW } from 'virtual:pwa-register';

import { parseBuzzwords } from './core/csv';
import { createStore, type Snapshot, type StorageLike, type StoreEvent } from './core/store';
import type { Buzzword } from './core/types';
import { setupAssets } from './ui/assets';
import { createGameView } from './ui/board';
import { createCelebration } from './ui/celebration';
import { copyText } from './ui/dom';
import { createHaptics } from './ui/haptics';
import { createOnboarding } from './ui/onboarding';
import { createErrorScreen, createLoadingScreen, createScreenHost } from './ui/screens';
import type { ScreenHost } from './ui/screens';
import { createCodeSheet } from './ui/sheet';
import { createStartScreen } from './ui/start';
import { createToast } from './ui/toast';

const appElement = document.querySelector<HTMLElement>('#app');
if (appElement === null) {
  throw new Error('Elemento #app non trovato.');
}

// Il service worker si registra solo in produzione: in dev Vite serve i file vivi.
if (import.meta.env.PROD) {
  registerSW({ immediate: true });
}

void boot(appElement);

interface LoadFailure {
  readonly message: string;
  readonly detail: string;
}

type LoadResult =
  | { readonly ok: true; readonly words: readonly Buzzword[] }
  | { readonly ok: false; readonly failure: LoadFailure };

async function boot(app: HTMLElement): Promise<void> {
  const host = createScreenHost(app);
  host.mount('loading', createLoadingScreen());
  host.show('loading');

  const result = await loadBuzzwords();
  host.unmount('loading');

  if (!result.ok) {
    host.mount(
      'error',
      createErrorScreen(result.failure, () => {
        window.location.reload();
      }),
    );
    host.show('error');
    return;
  }

  startApp(host, result.words);
}

async function loadBuzzwords(): Promise<LoadResult> {
  const url = new URL('buzzwords.csv', document.baseURI);

  let response: Response;
  try {
    response = await fetch(url, { cache: 'no-cache' });
  } catch (error) {
    return {
      ok: false,
      failure: {
        message: 'Non riesco a caricare le buzzword. Ricarica la pagina.',
        detail: `richiesta fallita: ${describeError(error)}`,
      },
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      failure: {
        message: 'Non riesco a caricare le buzzword. Ricarica la pagina.',
        detail: `HTTP ${response.status} su ${url.pathname}`,
      },
    };
  }

  let raw: string;
  try {
    raw = await response.text();
  } catch (error) {
    return {
      ok: false,
      failure: {
        message: 'Non riesco a caricare le buzzword. Ricarica la pagina.',
        detail: `lettura fallita: ${describeError(error)}`,
      },
    };
  }

  const parsed = parseBuzzwords(raw);
  if (!parsed.ok) {
    return {
      ok: false,
      failure: {
        message: `Il file delle buzzword non è valido: ${parsed.reason}.`,
        detail: parsed.detail,
      },
    };
  }

  return { ok: true, words: parsed.words };
}

function startApp(host: ScreenHost, words: readonly Buzzword[]): void {
  // Gli asset sono opzionali e già decisi a build time: nessuna rete all'avvio.
  setupAssets();

  const store = createStore({
    words,
    storage: getStorage(),
    seedSource: randomSeed,
    initialHash: window.location.hash.length > 1 ? window.location.hash : null,
  });

  // L'hash ha già fatto il suo lavoro: tenerlo congelerebbe lo stato nell'URL.
  if (window.location.hash.startsWith('#c=')) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  }

  const toast = createToast(host.layers);
  const haptics = createHaptics(() => store.snapshot().settings.haptics);

  const copy = async (text: string, message: string): Promise<void> => {
    const done = await copyText(text);
    toast.show(done ? message : 'Copia non riuscita');
  };

  const sheet = createCodeSheet(host.layers, {
    onCopyCode: () => {
      const code = store.snapshot().code;
      if (code !== null) {
        void copy(code, 'Copiato');
      }
    },
    onCopyLink: () => {
      const code = store.snapshot().code;
      if (code !== null) {
        void copy(shareLink(code), 'Copiato');
      }
    },
    onApplyCode: (raw: string): boolean => {
      const applied = store.applyCode(raw);
      toast.show(applied ? 'Carta caricata' : 'Codice non valido');
      return applied;
    },
    onNewCard: () => {
      store.newCard();
    },
  });

  function openSheet(): void {
    sheet.update(store.snapshot());
    sheet.open();
  }

  const onboarding = createOnboarding({
    onComplete: () => {
      store.completeOnboarding();
    },
  });
  host.layers.append(onboarding.element);

  const celebration = createCelebration(host.layers);

  const game = createGameView({
    onToggle: (cellIndex: number) => {
      store.toggleCell(cellIndex);
    },
    onMenu: openSheet,
    onCopyCode: () => {
      const code = store.snapshot().code;
      if (code !== null) {
        void copy(code, 'Codice copiato');
      }
    },
    onCopyResult: () => {
      const state = store.snapshot();
      if (state.code !== null) {
        void copy(formatResult(state, state.code), 'Copiato');
      }
    },
  });

  const start = createStartScreen({
    onStart: () => {
      store.startGame();
    },
    onOpenCode: openSheet,
  });

  host.mount('start', start);
  host.mount('game', game.element);

  const render = (state: Snapshot, event: StoreEvent | null): void => {
    if (state.screen === 'onboarding') {
      host.show('start');
      onboarding.open();
    } else if (state.screen === 'game') {
      onboarding.close();
      host.show('game');
      game.update(state, event);
    } else {
      onboarding.close();
      host.show('start');
    }

    sheet.update(state);

    if (event !== null) {
      if (event.type === 'toggle') {
        haptics.tap();
      } else if (event.type === 'bingo') {
        haptics.bingo();
        celebration.play(event.count);
      }
    }
  };

  store.subscribe(render);
  render(store.snapshot(), null);
}

function getStorage(): StorageLike | null {
  try {
    const storage = window.localStorage;
    const probe = 'cb.v1.probe';
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return storage;
  } catch {
    return null;
  }
}

function randomSeed(): number {
  const buffer = new Uint32Array(1);
  window.crypto.getRandomValues(buffer);
  return (buffer[0] ?? 0) & 0x3fffffff;
}

function shareLink(code: string): string {
  return `${window.location.origin}${window.location.pathname}#c=${code}`;
}

function formatResult(state: Snapshot, code: string): string {
  const words = state.foundWords.map((word) => word.text).join(' · ');
  return [
    'CORPORATE BINGO',
    `Carta: ${code}`,
    `Trovate: ${state.foundCount}/24 · BINGO ×${state.bingoCount}`,
    '',
    words,
    '',
    `Rigioca la stessa carta: ${shareLink(code)}`,
  ].join('\n');
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : 'errore sconosciuto';
}
