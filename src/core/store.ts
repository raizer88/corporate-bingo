import {
  MASK_ALL,
  bitForCell,
  buildCard,
  foundWords,
  isBitSet,
  popcount,
  toggleBit,
} from './card';
import { encodeCode, parseCode } from './codec';
import { bingoCount, completedLines } from './lines';
import type { Buzzword, Card, CardCode, Settings } from './types';

export const STORAGE_KEYS = {
  code: 'cb.v1.code',
  onboarded: 'cb.v1.onboarded',
  settings: 'cb.v1.settings',
} as const;

export const DEFAULT_SETTINGS: Settings = Object.freeze({ haptics: true });

export type Screen = 'start' | 'onboarding' | 'game';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface Snapshot {
  readonly screen: Screen;
  readonly card: Card | null;
  readonly mask: number;
  readonly code: string | null;
  readonly foundCount: number;
  readonly foundWords: readonly Buzzword[];
  readonly bingoCount: number;
  readonly completedLines: readonly number[];
  readonly onboarded: boolean;
  readonly settings: Settings;
}

export type StoreEvent =
  | { readonly type: 'bingo'; readonly cell: number; readonly count: number }
  | { readonly type: 'toggle'; readonly cell: number; readonly selected: boolean }
  | { readonly type: 'card' }
  | { readonly type: 'screen' }
  | { readonly type: 'settings' };

export interface StoreDeps {
  readonly words: readonly Buzzword[];
  readonly storage: StorageLike | null;
  readonly seedSource: () => number;
  /** `location.hash` all'avvio, ad esempio `#c=CB1-...`; ha precedenza sullo storage. */
  readonly initialHash: string | null;
}

export interface Store {
  snapshot(): Snapshot;
  subscribe(listener: (snapshot: Snapshot, event: StoreEvent | null) => void): () => void;
  startGame(): void;
  completeOnboarding(): void;
  toggleCell(cellIndex: number): boolean;
  newCard(): void;
  applyCode(raw: string): boolean;
  setHaptics(enabled: boolean): void;
}

type Listener = (snapshot: Snapshot, event: StoreEvent | null) => void;

function readRaw(storage: StorageLike | null, key: string): string | null {
  if (storage === null) {
    return null;
  }
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function writeRaw(storage: StorageLike | null, key: string, value: string): void {
  if (storage === null) {
    return;
  }
  try {
    storage.setItem(key, value);
  } catch {
    // Safari in navigazione privata: il gioco continua senza persistenza.
  }
}

function readSettings(storage: StorageLike | null): Settings {
  const raw = readRaw(storage, STORAGE_KEYS.settings);
  if (raw === null) {
    return DEFAULT_SETTINGS;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null) {
      const value = (parsed as Record<string, unknown>)['haptics'];
      if (typeof value === 'boolean') {
        return { haptics: value };
      }
    }
  } catch {
    // JSON rovinato: si torna ai default.
  }
  return DEFAULT_SETTINGS;
}

/**
 * Unico punto di verità dello stato. Non tocca il DOM: storage e sorgente del seed
 * sono iniettati, così il dominio resta testabile in ambiente node.
 */
export function createStore(deps: StoreDeps): Store {
  let screen: Screen = 'start';
  let card: Card | null = null;
  let mask = 0;
  let onboarded = readRaw(deps.storage, STORAGE_KEYS.onboarded) === '1';
  let settings = readSettings(deps.storage);
  const listeners = new Set<Listener>();

  const persistCode = (): void => {
    if (card !== null) {
      writeRaw(deps.storage, STORAGE_KEYS.code, encodeCode(card.seed, mask));
    }
  };

  const applyParsed = (parsed: CardCode): void => {
    card = buildCard(deps.words, parsed.seed);
    mask = parsed.mask & MASK_ALL;
    screen = 'game';
    persistCode();
  };

  const restoreFromRaw = (raw: string | null): boolean => {
    if (raw === null) {
      return false;
    }
    const parsed = parseCode(raw);
    if (parsed === null) {
      return false;
    }
    try {
      card = buildCard(deps.words, parsed.seed);
    } catch {
      return false;
    }
    mask = parsed.mask & MASK_ALL;
    return true;
  };

  // All'avvio il codice nell'hash vince sullo storage.
  const initial = deps.initialHash === null ? null : parseCode(deps.initialHash);
  if (initial !== null) {
    try {
      applyParsed(initial);
    } catch {
      card = null;
    }
  } else if (restoreFromRaw(readRaw(deps.storage, STORAGE_KEYS.code))) {
    screen = 'game';
  }

  const snapshot = (): Snapshot => ({
    screen,
    card,
    mask,
    code: card === null ? null : encodeCode(card.seed, mask),
    foundCount: popcount(mask),
    foundWords: card === null ? [] : foundWords(card, mask),
    bingoCount: bingoCount(mask),
    completedLines: completedLines(mask),
    onboarded,
    settings,
  });

  const notify = (event: StoreEvent | null): void => {
    const state = snapshot();
    for (const listener of [...listeners]) {
      listener(state, event);
    }
  };

  const makeCard = (): Card => buildCard(deps.words, deps.seedSource() & 0x3fffffff);

  return {
    snapshot,
    subscribe(listener: Listener): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    startGame(): void {
      if (card === null) {
        card = makeCard();
        mask = 0;
      }
      screen = onboarded ? 'game' : 'onboarding';
      persistCode();
      notify({ type: 'screen' });
    },
    completeOnboarding(): void {
      onboarded = true;
      writeRaw(deps.storage, STORAGE_KEYS.onboarded, '1');
      if (card === null) {
        card = makeCard();
        mask = 0;
        persistCode();
      }
      screen = 'game';
      notify({ type: 'screen' });
    },
    toggleCell(cellIndex: number): boolean {
      if (card === null) {
        return false;
      }
      const bit = bitForCell(cellIndex);
      if (bit === null) {
        return false;
      }
      const previousMask = mask;
      const before = bingoCount(previousMask);
      mask = toggleBit(previousMask, bit);
      const selected = !isBitSet(previousMask, bit);
      persistCode();
      const after = bingoCount(mask);
      if (after > before) {
        notify({ type: 'bingo', cell: cellIndex, count: after });
      } else {
        notify({ type: 'toggle', cell: cellIndex, selected });
      }
      return true;
    },
    newCard(): void {
      card = makeCard();
      mask = 0;
      screen = 'game';
      persistCode();
      notify({ type: 'card' });
    },
    applyCode(raw: string): boolean {
      const parsed = parseCode(raw);
      if (parsed === null) {
        return false;
      }
      try {
        applyParsed(parsed);
      } catch {
        return false;
      }
      notify({ type: 'card' });
      return true;
    },
    setHaptics(enabled: boolean): void {
      settings = { haptics: enabled };
      writeRaw(deps.storage, STORAGE_KEYS.settings, JSON.stringify(settings));
      notify({ type: 'settings' });
    },
  };
}
