import type { CardCode } from './types';

/** Crockford base32: niente I, L, O, U per evitare confusione alla lettura. */
export const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const CODE_PREFIX = 'CB1';

const SEED_DIGITS = 6;
const MASK_DIGITS = 5;
const PAYLOAD_LENGTH = SEED_DIGITS + MASK_DIGITS;
const CODE_LENGTH = CODE_PREFIX.length + PAYLOAD_LENGTH + 1;

export const SEED_MAX = 0x3fffffff;
export const MASK_MAX = 0xffffff;

const VALUE_BY_CHAR: ReadonlyMap<string, number> = new Map(
  Array.from(ALPHABET, (char, value) => [char, value] as const),
);

function base32Value(char: string): number | null {
  const value = VALUE_BY_CHAR.get(char);
  return value === undefined ? null : value;
}

function encodeBase32(value: number, digits: number): string {
  let output = '';
  for (let position = digits - 1; position >= 0; position -= 1) {
    const digit = Math.floor(value / 32 ** position) % 32;
    output += ALPHABET[digit] ?? '0';
  }
  return output;
}

/**
 * Checksum a un carattere sui soli 11 caratteri di payload:
 * `(Σ v[i]·(i+1) + 11) mod 32`.
 */
export function computeChecksum(payload: string): number {
  let sum = 0;
  for (let index = 0; index < payload.length; index += 1) {
    const value = base32Value(payload.charAt(index)) ?? 0;
    sum += value * (index + 1);
  }
  return (sum + 11) % 32;
}

/** Codice canonico con trattini: `CB1-XXXXXX-YYYYY-Z`. */
export function encodeCode(seed: number, mask: number): string {
  if (!Number.isInteger(seed) || seed < 0 || seed > SEED_MAX) {
    throw new RangeError(`Seed fuori intervallo: ${seed}`);
  }
  if (!Number.isInteger(mask) || mask < 0 || mask > MASK_MAX) {
    throw new RangeError(`Maschera fuori intervallo: ${mask}`);
  }
  const payload = encodeBase32(seed, SEED_DIGITS) + encodeBase32(mask, MASK_DIGITS);
  const checksum = ALPHABET.charAt(computeChecksum(payload));
  return `${CODE_PREFIX}-${payload.slice(0, SEED_DIGITS)}-${payload.slice(SEED_DIGITS)}-${checksum}`;
}

/**
 * Parser tollerante: case-insensitive, ignora spazi, trattini e prefisso `#c=`,
 * mappa O→0, I→1, L→1, U→V. Restituisce `null` se lunghezza o checksum non tornano.
 */
export function parseCode(input: string): CardCode | null {
  const trimmed = input.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const hashIndex = trimmed.indexOf('#c=');
  let text = hashIndex >= 0 ? trimmed.slice(hashIndex + 3) : trimmed.replace(/^#/, '');
  text = text.toUpperCase();
  if (text.startsWith('C=')) {
    text = text.slice(2);
  }

  text = text
    .replace(/[\s\-_]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
    .replace(/U/g, 'V');

  if (!text.startsWith(CODE_PREFIX) || text.length !== CODE_LENGTH) {
    return null;
  }

  const payload = text.slice(CODE_PREFIX.length, CODE_PREFIX.length + PAYLOAD_LENGTH);
  const checksumChar = text.charAt(CODE_LENGTH - 1);

  let seed = 0;
  for (let index = 0; index < SEED_DIGITS; index += 1) {
    const value = base32Value(payload.charAt(index));
    if (value === null) {
      return null;
    }
    seed = seed * 32 + value;
  }

  let mask = 0;
  for (let index = SEED_DIGITS; index < PAYLOAD_LENGTH; index += 1) {
    const value = base32Value(payload.charAt(index));
    if (value === null) {
      return null;
    }
    mask = mask * 32 + value;
  }

  if (mask > MASK_MAX) {
    return null;
  }
  if (ALPHABET.charAt(computeChecksum(payload)) !== checksumChar) {
    return null;
  }

  return { seed, mask };
}
