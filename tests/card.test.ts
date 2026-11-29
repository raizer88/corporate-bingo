import { describe, expect, it } from 'vitest';
import {
  CARD_CELLS,
  FREE_INDEX,
  MASK_ALL,
  bitForCell,
  buildCard,
  foundWords,
  isBitSet,
  isCellFound,
  popcount,
  toggleBit,
} from '../src/core/card';
import type { Buzzword } from '../src/core/types';

const WORDS: readonly Buzzword[] = Array.from({ length: 50 }, (_, index) => ({
  id: index + 1,
  text: `Voce numero ${index + 1}`,
}));

const EXPECTED_IDS = [
  21, 7, 19, 6, 22, 3, 33, 32, 11, 23, 43, 12, 28, 42, 48, 4, 29, 47, 37, 27, 45, 20, 49, 35,
];

function cardIds(seed: number, words: readonly Buzzword[] = WORDS): number[] {
  return buildCard(words, seed).cells
    .filter((cell) => cell.kind === 'word')
    .map((cell) => cell.word?.id ?? -1);
}

function maskForCells(cells: readonly number[]): number {
  let mask = 0;
  for (const cellIndex of cells) {
    const bit = bitForCell(cellIndex);
    if (bit !== null) {
      mask |= 1 << bit;
    }
  }
  return mask;
}

describe('buildCard', () => {
  it('produce il vettore atteso con seed 0x1234567', () => {
    expect(cardIds(0x1234567)).toEqual(EXPECTED_IDS);
  });

  it('non dipende dall ordine di arrivo delle buzzword', () => {
    expect(cardIds(0x1234567, [...WORDS].reverse())).toEqual(EXPECTED_IDS);
  });

  it('produce 25 celle con il centro libero', () => {
    const card = buildCard(WORDS, 0x1234567);
    expect(card.cells).toHaveLength(CARD_CELLS);
    const center = card.cells[FREE_INDEX];
    expect(center?.kind).toBe('free');
    expect(center?.word).toBeNull();
    expect(card.cells.filter((cell) => cell.kind === 'word')).toHaveLength(24);
    expect(new Set(cardIds(0x1234567)).size).toBe(24);
  });

  it('è deterministica e cambia cambiando seed', () => {
    expect(cardIds(99)).toEqual(cardIds(99));
    expect(cardIds(99)).not.toEqual(cardIds(100));
  });

  it('richiede almeno 24 buzzword', () => {
    expect(() => buildCard(WORDS.slice(0, 23), 1)).toThrow();
  });
});

describe('maschera e bit', () => {
  it('mappa i bit sulle 24 celle non-centro in ordine row-major', () => {
    expect(bitForCell(0)).toBe(0);
    expect(bitForCell(11)).toBe(11);
    expect(bitForCell(12)).toBeNull();
    expect(bitForCell(13)).toBe(12);
    expect(bitForCell(24)).toBe(23);
    expect(bitForCell(25)).toBeNull();
  });

  it('accende e spegne un bit in modo idempotente', () => {
    const mask = toggleBit(0, 3);
    expect(isBitSet(mask, 3)).toBe(true);
    expect(toggleBit(mask, 3)).toBe(0);
    expect(popcount(0)).toBe(0);
    expect(popcount(MASK_ALL)).toBe(24);
    expect(popcount(mask)).toBe(1);
  });

  it('considera trovato il centro anche con maschera vuota', () => {
    expect(isCellFound(FREE_INDEX, 0)).toBe(true);
    expect(isCellFound(0, 0)).toBe(false);
    expect(isCellFound(0, 1)).toBe(true);
  });

  it('elenca le buzzword trovate in ordine row-major', () => {
    const card = buildCard(WORDS, 0x1234567);
    const mask = maskForCells([24, 0, 13]);
    const words = foundWords(card, mask).map((word) => word.id);
    const expected = [0, 13, 24].map((cellIndex) => card.cells[cellIndex]?.word?.id ?? -1);
    expect(words).toEqual(expected);
  });
});
