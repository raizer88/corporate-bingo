import { mulberry32 } from './rng';
import type { Buzzword, Card, CardCell } from './types';

export const CARD_CELLS = 25;
export const WORD_CELLS = 24;
export const FREE_INDEX = 12;
export const MASK_ALL = 0xffffff;

/** Indici delle 24 celle non-centro, in ordine row-major: bit `b` ↔ `NON_FREE_CELLS[b]`. */
export const NON_FREE_CELLS: readonly number[] = Object.freeze(
  Array.from({ length: CARD_CELLS }, (_, index) => index).filter((index) => index !== FREE_INDEX),
);

const BIT_BY_CELL: ReadonlyMap<number, number> = new Map(
  NON_FREE_CELLS.map((cellIndex, bit) => [cellIndex, bit] as const),
);

export function bitForCell(cellIndex: number): number | null {
  const bit = BIT_BY_CELL.get(cellIndex);
  return bit === undefined ? null : bit;
}

export function cellForBit(bit: number): number | null {
  const cell = NON_FREE_CELLS[bit];
  return cell === undefined ? null : cell;
}

export function isBitSet(mask: number, bit: number): boolean {
  return ((mask >>> bit) & 1) === 1;
}

export function toggleBit(mask: number, bit: number): number {
  return (mask ^ (1 << bit)) & MASK_ALL;
}

export function popcount(mask: number): number {
  let value = mask & MASK_ALL;
  let count = 0;
  while (value !== 0) {
    value &= value - 1;
    count += 1;
  }
  return count;
}

/** La cella è "trovata" se è il centro libero oppure se il suo bit è acceso. */
export function isCellFound(cellIndex: number, mask: number): boolean {
  if (cellIndex === FREE_INDEX) {
    return true;
  }
  const bit = bitForCell(cellIndex);
  return bit !== null && isBitSet(mask, bit);
}

/**
 * Costruisce una carta deterministica: buzzword ordinate per id, Fisher-Yates con
 * mulberry32, prime 24 estratte e inserite nelle celle row-major saltando il centro.
 */
export function buildCard(words: readonly Buzzword[], seed: number): Card {
  if (words.length < WORD_CELLS) {
    throw new Error(`Servono almeno ${WORD_CELLS} buzzword per costruire una carta.`);
  }

  const deck = [...words].sort((left, right) => left.id - right.id);
  const rng = mulberry32(seed);

  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const current = deck[i];
    const target = deck[j];
    if (current === undefined || target === undefined) {
      continue;
    }
    deck[i] = target;
    deck[j] = current;
  }

  const picked = deck.slice(0, WORD_CELLS);
  const cells: CardCell[] = [];
  let next = 0;

  for (let index = 0; index < CARD_CELLS; index += 1) {
    if (index === FREE_INDEX) {
      cells.push({ index, kind: 'free', word: null });
      continue;
    }
    const word = picked[next];
    if (word === undefined) {
      throw new Error('Carta incompleta: buzzword insufficienti.');
    }
    next += 1;
    cells.push({ index, kind: 'word', word });
  }

  return { seed, cells };
}

/** Buzzword trovate in ordine row-major (per la copia del risultato). */
export function foundWords(card: Card, mask: number): readonly Buzzword[] {
  const result: Buzzword[] = [];
  for (const cell of card.cells) {
    if (cell.kind === 'word' && cell.word !== null && isCellFound(cell.index, mask)) {
      result.push(cell.word);
    }
  }
  return result;
}
