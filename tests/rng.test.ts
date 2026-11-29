import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/core/rng';

describe('mulberry32', () => {
  it('produce la sequenza attesa per il seed 0x1234567', () => {
    const rng = mulberry32(0x1234567);
    const values = [rng(), rng(), rng(), rng(), rng()];
    expect(values.map((value) => Number(value.toFixed(6)))).toEqual([
      0.082597, 0.528092, 0.15365, 0.257833, 0.342291,
    ]);
  });

  it('è deterministico', () => {
    const first = mulberry32(42);
    const second = mulberry32(42);
    for (let index = 0; index < 1000; index += 1) {
      expect(first()).toBe(second());
    }
  });

  it('resta nell intervallo [0, 1)', () => {
    const rng = mulberry32(0xdeadbeef);
    for (let index = 0; index < 10000; index += 1) {
      const value = rng();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('cambia sequenza cambiando seed', () => {
    const first = mulberry32(1);
    const second = mulberry32(2);
    expect(first()).not.toBe(second());
  });
});
