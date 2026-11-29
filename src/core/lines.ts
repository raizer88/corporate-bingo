import { isCellFound } from './card';

/**
 * Le dodici linee vincenti, in indici di cella row-major.
 * Cinque righe, cinque colonne, due diagonali.
 */
export const LINES: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4],
  [5, 6, 7, 8, 9],
  [10, 11, 12, 13, 14],
  [15, 16, 17, 18, 19],
  [20, 21, 22, 23, 24],
  [0, 5, 10, 15, 20],
  [1, 6, 11, 16, 21],
  [2, 7, 12, 17, 22],
  [3, 8, 13, 18, 23],
  [4, 9, 14, 19, 24],
  [0, 6, 12, 18, 24],
  [4, 8, 12, 16, 20],
];

/** Indici delle linee complete, nell'ordine di `LINES`. */
export function completedLines(mask: number): readonly number[] {
  const completed: number[] = [];
  for (const [index, line] of LINES.entries()) {
    if (line.every((cellIndex) => isCellFound(cellIndex, mask))) {
      completed.push(index);
    }
  }
  return completed;
}

export function bingoCount(mask: number): number {
  return completedLines(mask).length;
}

export function isLineComplete(lineIndex: number, mask: number): boolean {
  const line = LINES[lineIndex];
  return line !== undefined && line.every((cellIndex) => isCellFound(cellIndex, mask));
}

/**
 * Celle della linea completa: usata per il glow. Il centro è incluso, è sempre trovato.
 */
export function lineCells(lineIndex: number): readonly number[] {
  return LINES[lineIndex] ?? [];
}
