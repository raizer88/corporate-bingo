import type { Buzzword } from './types';

export const EXPECTED_ROWS = 50;
export const MAX_TEXT_LENGTH = 22;
export const MIN_WORDS = 2;
export const MAX_WORDS = 3;
export const CSV_HEADER = 'id,testo';

export type ParseResult =
  | { readonly ok: true; readonly words: readonly Buzzword[] }
  | { readonly ok: false; readonly reason: string; readonly detail: string };

/**
 * Normalizzazione usata solo per scovare i duplicati: minuscole, accenti rimossi,
 * spazi compattati. Non modifica il testo mostrato in cella.
 */
export function normalizeWord(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function countWords(text: string): number {
  return text.split(/\s+/).filter((part) => part.length > 0).length;
}

function fail(reason: string, detail: string): ParseResult {
  return { ok: false, reason, detail };
}

/**
 * Legge e valida il CSV delle buzzword. Accetta sia LF sia CRLF, rifiuta BOM,
 * intestazione diversa, righe non `id,testo`, id fuori intervallo o duplicati,
 * testi vuoti, troppo lunghi, con un numero di parole diverso da 2-3 e duplicati
 * anche dopo normalizzazione.
 */
export function parseBuzzwords(raw: string): ParseResult {
  if (raw.length === 0) {
    return fail('file vuoto', "il CSV deve contenere l'intestazione e 50 righe di dati");
  }
  if (raw.charCodeAt(0) === 0xfeff) {
    return fail("BOM all'inizio del file", 'salva il CSV in UTF-8 senza BOM');
  }

  const lines = raw.split(/\r?\n/);
  for (;;) {
    const last = lines.at(-1);
    if (last === undefined || last.trim().length > 0) {
      break;
    }
    lines.pop();
  }

  const header = lines.at(0);
  if (header === undefined) {
    return fail('file vuoto', "il CSV deve contenere l'intestazione e 50 righe di dati");
  }
  if (header.trim() !== CSV_HEADER) {
    const found = header.trim().slice(0, 40);
    return fail("manca l'intestazione id,testo", `prima riga trovata: «${found}»`);
  }

  const dataLines = lines.slice(1);
  if (dataLines.length !== EXPECTED_ROWS) {
    return fail(
      `${EXPECTED_ROWS} righe di dati attese, ${dataLines.length} trovate`,
      'ogni riga deve avere id e testo, senza righe vuote in mezzo',
    );
  }

  const words: Buzzword[] = [];
  const seenIds = new Set<number>();
  const seenTexts = new Map<string, number>();

  for (const [position, line] of dataLines.entries()) {
    const lineNumber = position + 2;
    const parts = line.split(',');
    if (parts.length !== 2) {
      return fail(`riga ${lineNumber}: formato non valido`, 'ogni riga deve essere id,testo senza virgole');
    }
    const rawId = (parts[0] ?? '').trim();
    const rawText = (parts[1] ?? '').trim();

    if (!/^\d+$/.test(rawId)) {
      return fail(`riga ${lineNumber}: id non numerico`, `trovato «${rawId.slice(0, 12)}»`);
    }
    const id = Number.parseInt(rawId, 10);
    if (id < 1 || id > EXPECTED_ROWS) {
      return fail(`riga ${lineNumber}: id fuori intervallo`, `l'id ${id} deve stare tra 1 e ${EXPECTED_ROWS}`);
    }
    if (seenIds.has(id)) {
      return fail(`riga ${lineNumber}: id duplicato`, `l'id ${id} è già stato usato`);
    }
    seenIds.add(id);

    if (rawText.length === 0) {
      return fail(`riga ${lineNumber}: testo vuoto`, 'ogni id deve avere una buzzword');
    }
    if (rawText.length > MAX_TEXT_LENGTH) {
      return fail(
        `riga ${lineNumber}: testo di ${rawText.length} caratteri`,
        `massimo ${MAX_TEXT_LENGTH} caratteri, «${rawText}» ne ha ${rawText.length}`,
      );
    }
    const wordCount = countWords(rawText);
    if (wordCount < MIN_WORDS || wordCount > MAX_WORDS) {
      return fail(
        `riga ${lineNumber}: testo di ${wordCount} parole`,
        `ogni buzzword deve avere da ${MIN_WORDS} a ${MAX_WORDS} parole`,
      );
    }

    const normalized = normalizeWord(rawText);
    const previousLine = seenTexts.get(normalized);
    if (previousLine !== undefined) {
      return fail(`riga ${lineNumber}: testo duplicato`, `«${rawText}» ripete la riga ${previousLine}`);
    }
    seenTexts.set(normalized, lineNumber);

    words.push({ id, text: rawText });
  }

  return { ok: true, words };
}
