import { describe, expect, it } from 'vitest';
import csvRaw from '../public/buzzwords.csv?raw';
import {
  MAX_TEXT_LENGTH,
  countWords,
  normalizeWord,
  parseBuzzwords,
} from '../src/core/csv';
import type { Buzzword } from '../src/core/types';

const BASE_ROWS = Array.from({ length: 50 }, (_, index) => `${index + 1},Voce numero ${index + 1}`);

function buildCsv(rows: readonly string[]): string {
  return ['id,testo', ...rows].join('\n') + '\n';
}

function withRow(index: number, row: string): string {
  const rows = [...BASE_ROWS];
  rows[index] = row;
  return buildCsv(rows);
}

function expectFailure(raw: string): { reason: string; detail: string } {
  const result = parseBuzzwords(raw);
  expect(result.ok).toBe(false);
  if (result.ok) {
    throw new Error('Atteso un errore di validazione.');
  }
  return { reason: result.reason, detail: result.detail };
}

function bundledWords(): readonly Buzzword[] {
  const result = parseBuzzwords(csvRaw);
  if (!result.ok) {
    throw new Error(`buzzwords.csv non valido: ${result.reason}`);
  }
  return result.words;
}

describe('normalizeWord', () => {
  it('abbassa, toglie accenti e compatta gli spazi', () => {
    expect(normalizeWord('  Sinergia   Trasversale ')).toBe('sinergia trasversale');
    expect(normalizeWord('Priorità')).toBe('priorita');
    expect(normalizeWord('Città  metropolitana')).toBe('citta metropolitana');
  });
});

describe('parseBuzzwords', () => {
  it('accetta il CSV incluso nel sito', () => {
    const words = bundledWords();
    expect(words).toHaveLength(50);
    expect(words.map((word) => word.id)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
  });

  it('rispetta i vincoli di contenuto della specifica', () => {
    const words = bundledWords();
    for (const word of words) {
      expect(word.text.length).toBeLessThanOrEqual(MAX_TEXT_LENGTH);
      expect(countWords(word.text)).toBeGreaterThanOrEqual(2);
      expect(countWords(word.text)).toBeLessThanOrEqual(3);
      expect(word.text).not.toMatch(/[,;"'!?.:]$/);
    }
    const normalized = words.map((word) => normalizeWord(word.text));
    expect(new Set(normalized).size).toBe(words.length);

    const fusion = words.filter((word) =>
      /perimetro|logo|sinergie di gruppo|integrazione|azienda|entità|culture|comitato|industriale|brand/i.test(
        word.text,
      ),
    );
    expect(fusion.length).toBeGreaterThanOrEqual(8);
    expect(fusion.length).toBeLessThanOrEqual(12);

    const easy = words.filter((word) =>
      /sinerg|roadmap|quick win|ownership|allineamento|best practice|milestone|backlog|governance|next step|kpi|visione|processo|priorit|deliverable|stakeholder|change management|time to market|value proposition|agile|sprint|standup|all hands|deep dive|follow up|take away|game changer|scope creep|costo totale|zero silos/i.test(
        word.text,
      ),
    );
    expect(easy.length).toBeGreaterThanOrEqual(25);
  });

  it('accetta CRLF e riga finale vuota', () => {
    const raw = buildCsv(BASE_ROWS).replace(/\n/g, '\r\n') + '\r\n';
    const result = parseBuzzwords(raw);
    expect(result.ok).toBe(true);
  });

  it('rifiuta un file vuoto', () => {
    expect(expectFailure('').reason).toBe('file vuoto');
  });

  it('rifiuta il BOM', () => {
    expect(expectFailure('\ufeff' + buildCsv(BASE_ROWS)).reason).toContain('BOM');
  });

  it("rifiuta un'intestazione diversa", () => {
    const raw = buildCsv(BASE_ROWS).replace('id,testo', 'id,parola');
    expect(expectFailure(raw).reason).toContain('intestazione');
  });

  it('rifiuta un numero di righe diverso da 50', () => {
    const shortCsv = buildCsv(BASE_ROWS.slice(0, 49));
    expect(expectFailure(shortCsv).reason).toContain('49');
    const longCsv = buildCsv([...BASE_ROWS, '51,Voce numero 51']);
    expect(expectFailure(longCsv).reason).toContain('51');
  });

  it('rifiuta una riga con più di due colonne', () => {
    expect(expectFailure(withRow(3, '4,Voce numero 4,extra')).reason).toContain('formato');
  });

  it('rifiuta un id non numerico', () => {
    expect(expectFailure(withRow(0, 'uno,Voce numero 1')).reason).toContain('id non numerico');
  });

  it('rifiuta un id fuori intervallo', () => {
    expect(expectFailure(withRow(49, '51,Voce numero 50')).reason).toContain('fuori intervallo');
    expect(expectFailure(withRow(0, '0,Voce numero 1')).reason).toContain('fuori intervallo');
  });

  it('rifiuta un id duplicato', () => {
    expect(expectFailure(withRow(1, '1,Voce numero 2')).reason).toContain('duplicato');
  });

  it('rifiuta un testo vuoto', () => {
    expect(expectFailure(withRow(2, '3,')).reason).toContain('vuoto');
  });

  it('rifiuta un testo oltre 22 caratteri', () => {
    const { reason } = expectFailure(withRow(2, '3,Parola davvero lunghissima'));
    expect(reason).toContain('caratteri');
  });

  it('rifiuta un testo con una sola parola', () => {
    expect(expectFailure(withRow(2, '3,Sinergia')).reason).toContain('parole');
  });

  it('rifiuta duplicati normalizzati', () => {
    const { reason, detail } = expectFailure(withRow(1, '2,voce numero 1'));
    expect(reason).toContain('duplicato');
    expect(detail).toContain('riga 2');
  });

  it('mantiene il testo originale, senza normalizzarlo', () => {
    const rows = [...BASE_ROWS];
    rows[0] = '1,Priorità assolute';
    const result = parseBuzzwords(buildCsv(rows));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.words[0]?.text).toBe('Priorità assolute');
    }
  });
});
