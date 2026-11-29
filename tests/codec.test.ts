import { describe, expect, it } from 'vitest';
import {
  ALPHABET,
  MASK_MAX,
  SEED_MAX,
  computeChecksum,
  encodeCode,
  parseCode,
} from '../src/core/codec';
import { mulberry32 } from '../src/core/rng';

const EXPECTED_CODE = 'CB1-0J6HB7-ANANA-E';
const EXPECTED_SEED = 0x1234567;
const EXPECTED_MASK = 0b101010101010101010101010;

function withChecksum(payload: string): string {
  return `CB1-${payload.slice(0, 6)}-${payload.slice(6)}-${ALPHABET.charAt(computeChecksum(payload))}`;
}

describe('encodeCode', () => {
  it('produce il codice atteso dalla specifica', () => {
    expect(encodeCode(EXPECTED_SEED, EXPECTED_MASK)).toBe(EXPECTED_CODE);
  });

  it('codifica i valori massimi', () => {
    expect(encodeCode(SEED_MAX, MASK_MAX)).toBe('CB1-ZZZZZZ-FZZZZ-S');
  });

  it('rifiuta valori fuori intervallo', () => {
    expect(() => encodeCode(-1, 0)).toThrow(RangeError);
    expect(() => encodeCode(SEED_MAX + 1, 0)).toThrow(RangeError);
    expect(() => encodeCode(0, MASK_MAX + 1)).toThrow(RangeError);
    expect(() => encodeCode(1.5, 0)).toThrow(RangeError);
  });
});

describe('parseCode', () => {
  it('decodifica il codice canonico', () => {
    expect(parseCode(EXPECTED_CODE)).toEqual({ seed: EXPECTED_SEED, mask: EXPECTED_MASK });
  });

  it('tollera minuscole, spazi, trattini e prefisso #c=', () => {
    expect(parseCode(EXPECTED_CODE.toLowerCase())).toEqual({
      seed: EXPECTED_SEED,
      mask: EXPECTED_MASK,
    });
    expect(parseCode(EXPECTED_CODE.replace(/-/g, ' '))).toEqual({
      seed: EXPECTED_SEED,
      mask: EXPECTED_MASK,
    });
    expect(parseCode('#c=' + EXPECTED_CODE)).toEqual({ seed: EXPECTED_SEED, mask: EXPECTED_MASK });
    expect(parseCode('  https://bingo.raizer.top/#c=' + EXPECTED_CODE + '  ')).toEqual({
      seed: EXPECTED_SEED,
      mask: EXPECTED_MASK,
    });
    expect(parseCode('cb1 0J6HB7 ANANA E')).toEqual({ seed: EXPECTED_SEED, mask: EXPECTED_MASK });
  });

  it('mappa i caratteri simili (O→0, I/L→1, U→V)', () => {
    const zeros = encodeCode(0, 0);
    expect(parseCode(zeros.replace(/0/g, 'O'))).toEqual({ seed: 0, mask: 0 });

    const ones = encodeCode(1, 1);
    expect(parseCode(ones.replace(/1/g, 'I'))).toEqual({ seed: 1, mask: 1 });
    expect(parseCode(ones.replace(/1/g, 'L'))).toEqual({ seed: 1, mask: 1 });

    const withV = encodeCode(0, 27);
    expect(withV).toContain('V');
    expect(parseCode(withV.replace(/V/g, 'U'))).toEqual({ seed: 0, mask: 27 });
  });

  it('rifiuta un codice con checksum alterato', () => {
    const lastChar = EXPECTED_CODE.charAt(EXPECTED_CODE.length - 1);
    const replacement = lastChar === '0' ? '1' : '0';
    expect(parseCode(EXPECTED_CODE.slice(0, -1) + replacement)).toBeNull();
  });

  it('rifiuta un codice con un carattere di payload alterato', () => {
    const altered = EXPECTED_CODE.slice(0, 8) + 'A' + EXPECTED_CODE.slice(9);
    expect(parseCode(altered)).toBeNull();
  });

  it('rifiuta lunghezze errate, input vuoto e prefisso sbagliato', () => {
    expect(parseCode('')).toBeNull();
    expect(parseCode('   ')).toBeNull();
    expect(parseCode(EXPECTED_CODE.slice(0, -1))).toBeNull();
    expect(parseCode(EXPECTED_CODE + '0')).toBeNull();
    expect(parseCode(EXPECTED_CODE.replace('CB1', 'CB2'))).toBeNull();
  });

  it('rifiuta una maschera che sfora i 24 bit', () => {
    const overflow = withChecksum('000000' + 'ZZZZZ');
    expect(parseCode(overflow)).toBeNull();
  });

  it('fa il roundtrip su 500 coppie casuali', () => {
    const rng = mulberry32(0x5eed);
    for (let index = 0; index < 500; index += 1) {
      const seed = Math.floor(rng() * (SEED_MAX + 1));
      const mask = Math.floor(rng() * (MASK_MAX + 1));
      const code = encodeCode(seed, mask);
      expect(code).toHaveLength(18);
      expect(parseCode(code)).toEqual({ seed, mask });
    }
  });
});
