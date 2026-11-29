import { describe, expect, it } from 'vitest';
import { encodeCode } from '../src/core/codec';
import { createStore, STORAGE_KEYS, type StorageLike, type StoreEvent } from '../src/core/store';
import type { Buzzword } from '../src/core/types';

const WORDS: readonly Buzzword[] = Array.from({ length: 50 }, (_, index) => ({
  id: index + 1,
  text: `Voce numero ${index + 1}`,
}));

interface FakeStorage extends StorageLike {
  readonly data: Map<string, string>;
}

function createStorage(initial: Record<string, string> = {}): FakeStorage {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

function fixedSeed(seed: number): () => number {
  return () => seed;
}

function counterSeeds(...seeds: readonly number[]): () => number {
  let index = 0;
  return () => {
    const seed = seeds[index] ?? 0x0f0f0f0f;
    index += 1;
    return seed;
  };
}

describe('createStore', () => {
  it('parte dalla start screen senza carta', () => {
    const store = createStore({
      words: WORDS,
      storage: createStorage(),
      seedSource: fixedSeed(0x1234567),
      initialHash: null,
    });
    const state = store.snapshot();
    expect(state.screen).toBe('start');
    expect(state.card).toBeNull();
    expect(state.code).toBeNull();
    expect(state.foundCount).toBe(0);
    expect(state.bingoCount).toBe(0);
  });

  it('crea la carta e mostra l onboarding al primo avvio', () => {
    const storage = createStorage();
    const store = createStore({
      words: WORDS,
      storage,
      seedSource: fixedSeed(0x1234567),
      initialHash: null,
    });
    store.startGame();
    const state = store.snapshot();
    expect(state.screen).toBe('onboarding');
    expect(state.card?.seed).toBe(0x1234567);
    expect(state.code).toBe(encodeCode(0x1234567, 0));
    expect(storage.getItem(STORAGE_KEYS.code)).toBe(state.code);
    expect(storage.getItem(STORAGE_KEYS.onboarded)).toBeNull();

    store.completeOnboarding();
    expect(store.snapshot().screen).toBe('game');
    expect(storage.getItem(STORAGE_KEYS.onboarded)).toBe('1');
  });

  it('salta onboarding e start screen quando trova una carta salvata', () => {
    const code = encodeCode(0x1234567, 0b111);
    const storage = createStorage({ [STORAGE_KEYS.code]: code, [STORAGE_KEYS.onboarded]: '1' });
    const store = createStore({
      words: WORDS,
      storage,
      seedSource: fixedSeed(1),
      initialHash: null,
    });
    const state = store.snapshot();
    expect(state.screen).toBe('game');
    expect(state.foundCount).toBe(3);
    store.startGame();
    expect(store.snapshot().screen).toBe('game');
  });

  it('dà precedenza al codice nell hash rispetto allo storage', () => {
    const stored = encodeCode(0x1111111, 0);
    const shared = encodeCode(0x2222222, 0);
    const storage = createStorage({ [STORAGE_KEYS.code]: stored, [STORAGE_KEYS.onboarded]: '1' });
    const store = createStore({
      words: WORDS,
      storage,
      seedSource: fixedSeed(1),
      initialHash: `#c=${shared}`,
    });
    const state = store.snapshot();
    expect(state.screen).toBe('game');
    expect(state.card?.seed).toBe(0x2222222);
    expect(storage.getItem(STORAGE_KEYS.code)).toBe(shared);
  });

  it('ignora un hash non valido e riprende dallo storage', () => {
    const stored = encodeCode(0x1111111, 0);
    const storage = createStorage({ [STORAGE_KEYS.code]: stored });
    const store = createStore({
      words: WORDS,
      storage,
      seedSource: fixedSeed(1),
      initialHash: '#c=CB1-ROTTO',
    });
    expect(store.snapshot().card?.seed).toBe(0x1111111);
  });

  it('alterna una cella e salva il codice a ogni tap', () => {
    const storage = createStorage({ [STORAGE_KEYS.onboarded]: '1' });
    const store = createStore({
      words: WORDS,
      storage,
      seedSource: fixedSeed(0x1234567),
      initialHash: null,
    });
    store.startGame();
    expect(store.toggleCell(0)).toBe(true);
    const state = store.snapshot();
    expect(state.foundCount).toBe(1);
    expect(state.foundWords).toHaveLength(1);
    expect(storage.getItem(STORAGE_KEYS.code)).toBe(state.code);

    const code = state.code;
    expect(store.toggleCell(0)).toBe(true);
    expect(store.snapshot().foundCount).toBe(0);
    expect(store.snapshot().code).not.toBe(code);
  });

  it('considera trovato il centro e non lo rende selezionabile', () => {
    const storage = createStorage({ [STORAGE_KEYS.onboarded]: '1' });
    const store = createStore({
      words: WORDS,
      storage,
      seedSource: fixedSeed(0x1234567),
      initialHash: null,
    });
    store.startGame();
    const events: StoreEvent[] = [];
    store.subscribe((_state, event) => {
      if (event !== null) {
        events.push(event);
      }
    });
    expect(store.toggleCell(12)).toBe(false);
    expect(events).toHaveLength(0);
    expect(store.snapshot().foundCount).toBe(0);
  });

  it('emette un solo evento bingo quando più linee si chiudono insieme', () => {
    const storage = createStorage({ [STORAGE_KEYS.onboarded]: '1' });
    const store = createStore({
      words: WORDS,
      storage,
      seedSource: fixedSeed(0x1234567),
      initialHash: null,
    });
    store.startGame();

    const events: StoreEvent[] = [];
    store.subscribe((_state, event) => {
      if (event !== null) {
        events.push(event);
      }
    });

    for (const cellIndex of [1, 2, 3, 4, 5, 10, 15, 20]) {
      store.toggleCell(cellIndex);
    }
    expect(store.snapshot().bingoCount).toBe(0);

    events.length = 0;
    store.toggleCell(0); // chiude riga 0 e colonna 0 insieme
    expect(store.snapshot().bingoCount).toBe(2);
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({ type: 'bingo', cell: 0, count: 2 });
  });

  it('abbassa il contatore senza eventi bingo quando una linea si rompe', () => {
    const storage = createStorage({ [STORAGE_KEYS.onboarded]: '1' });
    const store = createStore({
      words: WORDS,
      storage,
      seedSource: fixedSeed(0x1234567),
      initialHash: null,
    });
    store.startGame();
    for (const cellIndex of [0, 1, 2, 3]) {
      store.toggleCell(cellIndex);
    }
    const events: StoreEvent[] = [];
    store.subscribe((_state, event) => {
      if (event !== null) {
        events.push(event);
      }
    });
    store.toggleCell(4);
    expect(store.snapshot().bingoCount).toBe(1);
    expect(events[0]).toEqual({ type: 'bingo', cell: 4, count: 1 });

    events.length = 0;
    store.toggleCell(0);
    expect(store.snapshot().bingoCount).toBe(0);
    expect(events).toEqual([{ type: 'toggle', cell: 0, selected: false }]);
  });

  it('carica il codice di un collega e ignora quelli non validi', () => {
    const storage = createStorage({ [STORAGE_KEYS.onboarded]: '1' });
    const store = createStore({
      words: WORDS,
      storage,
      seedSource: fixedSeed(0x1234567),
      initialHash: null,
    });
    store.startGame();

    const shared = encodeCode(0x0abcdef, 0xff);
    expect(store.applyCode(shared)).toBe(true);
    const state = store.snapshot();
    expect(state.card?.seed).toBe(0x0abcdef);
    expect(state.foundCount).toBe(8);
    expect(state.screen).toBe('game');
    expect(storage.getItem(STORAGE_KEYS.code)).toBe(shared);

    const before = store.snapshot();
    expect(store.applyCode('CB1-000000-00000-0')).toBe(false);
    expect(store.snapshot()).toEqual(before);
  });

  it('crea una nuova carta e azzera le selezioni', () => {
    const storage = createStorage({ [STORAGE_KEYS.onboarded]: '1' });
    const store = createStore({
      words: WORDS,
      storage,
      seedSource: counterSeeds(0x1111111, 0x2222222),
      initialHash: null,
    });
    store.startGame();
    store.toggleCell(0);
    const firstSeed = store.snapshot().card?.seed;
    store.newCard();
    const state = store.snapshot();
    expect(state.card?.seed).not.toBe(firstSeed);
    expect(state.foundCount).toBe(0);
    expect(state.screen).toBe('game');
  });

  it('funziona senza storage disponibile', () => {
    const store = createStore({
      words: WORDS,
      storage: null,
      seedSource: fixedSeed(0x1234567),
      initialHash: null,
    });
    expect(() => store.startGame()).not.toThrow();
    expect(() => store.toggleCell(0)).not.toThrow();
    expect(store.snapshot().code).not.toBeNull();
  });

  it('legge e salva le impostazioni', () => {
    const storage = createStorage({
      [STORAGE_KEYS.settings]: JSON.stringify({ haptics: false }),
    });
    const store = createStore({
      words: WORDS,
      storage,
      seedSource: fixedSeed(1),
      initialHash: null,
    });
    expect(store.snapshot().settings.haptics).toBe(false);
    store.setHaptics(true);
    expect(store.snapshot().settings.haptics).toBe(true);
    expect(storage.getItem(STORAGE_KEYS.settings)).toBe(JSON.stringify({ haptics: true }));
  });

  it('sopravvive a impostazioni corrotte', () => {
    const storage = createStorage({ [STORAGE_KEYS.settings]: '{non-json' });
    const store = createStore({
      words: WORDS,
      storage,
      seedSource: fixedSeed(1),
      initialHash: null,
    });
    expect(store.snapshot().settings.haptics).toBe(true);
  });
});
