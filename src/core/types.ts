/**
 * Tipi condivisi dal dominio del gioco. Nessun riferimento al DOM: questi tipi
 * descrivono solo dati e sono importabili dai test in ambiente node.
 */

export interface Buzzword {
  readonly id: number;
  readonly text: string;
}

export type CellKind = 'word' | 'free';

export interface CardCell {
  readonly index: number;
  readonly kind: CellKind;
  readonly word: Buzzword | null;
}

export interface Card {
  readonly seed: number;
  readonly cells: readonly CardCell[];
}

export interface Settings {
  readonly haptics: boolean;
}

/** Coppia seed + maschera decodificata da un codice carta. */
export interface CardCode {
  readonly seed: number;
  readonly mask: number;
}
