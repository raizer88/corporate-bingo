import { describe, expect, it } from 'vitest';
import { MASK_ALL, bitForCell, toggleBit } from '../src/core/card';
import { LINES, bingoCount, completedLines, isLineComplete } from '../src/core/lines';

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

describe('LINES', () => {
  it('contiene 12 linee da 5 celle valide', () => {
    expect(LINES).toHaveLength(12);
    for (const line of LINES) {
      expect(line).toHaveLength(5);
      expect(new Set(line).size).toBe(5);
      for (const cellIndex of line) {
        expect(cellIndex).toBeGreaterThanOrEqual(0);
        expect(cellIndex).toBeLessThanOrEqual(24);
      }
    }
  });

  it('copre 5 righe, 5 colonne e 2 diagonali', () => {
    expect(LINES[0]).toEqual([0, 1, 2, 3, 4]);
    expect(LINES[4]).toEqual([20, 21, 22, 23, 24]);
    expect(LINES[5]).toEqual([0, 5, 10, 15, 20]);
    expect(LINES[9]).toEqual([4, 9, 14, 19, 24]);
    expect(LINES[10]).toEqual([0, 6, 12, 18, 24]);
    expect(LINES[11]).toEqual([4, 8, 12, 16, 20]);
  });
});

describe('bingoCount', () => {
  it('conta zero linee a maschera vuota e dodici a maschera piena', () => {
    expect(bingoCount(0)).toBe(0);
    expect(bingoCount(MASK_ALL)).toBe(12);
    expect(completedLines(MASK_ALL)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it('riconosce una riga completa', () => {
    const mask = maskForCells([0, 1, 2, 3, 4]);
    expect(bingoCount(mask)).toBe(1);
    expect(completedLines(mask)).toEqual([0]);
    expect(isLineComplete(0, mask)).toBe(true);
    expect(isLineComplete(1, mask)).toBe(false);
  });

  it('conta il centro libero nelle colonne e nelle diagonali', () => {
    expect(completedLines(maskForCells([2, 7, 17, 22]))).toEqual([7]);
    expect(completedLines(maskForCells([0, 6, 18, 24]))).toEqual([10]);
    expect(completedLines(maskForCells([4, 8, 16, 20]))).toEqual([11]);
  });

  it('conta più linee chiuse dallo stesso tap', () => {
    // Riga 0 e colonna 0 si incontrano sulla cella 0.
    const mask = maskForCells([0, 1, 2, 3, 4, 5, 10, 15, 20]);
    expect(bingoCount(mask)).toBe(2);
    expect(completedLines(mask)).toEqual([0, 5]);
  });

  it('scende quando una linea viene rotta', () => {
    const full = maskForCells([0, 1, 2, 3, 4]);
    expect(bingoCount(full)).toBe(1);
    const broken = toggleBit(full, bitForCell(2) ?? -1);
    expect(bingoCount(broken)).toBe(0);
    expect(completedLines(broken)).toEqual([]);
  });

  it('ignora una linea incompleta di una sola cella', () => {
    expect(bingoCount(maskForCells([12]))).toBe(0);
  });
});
