import { FREE_INDEX, isCellFound } from '../core/card';
import { LINES } from '../core/lines';
import type { Snapshot, StoreEvent } from '../core/store';
import type { Card, CardCell } from '../core/types';
import { clear, el, replayClass } from './dom';

const WORD_TOTAL = 24;
const ROWS = 5;
const COLUMNS = 5;

interface CellView {
  readonly element: HTMLElement;
  readonly index: number;
  readonly label: string;
  readonly text: HTMLElement | null;
  readonly isFree: boolean;
}

export interface GameViewOptions {
  readonly onToggle: (cellIndex: number) => void;
  readonly onMenu: () => void;
  readonly onCopyCode: () => void;
  readonly onCopyResult: () => void;
}

export interface GameView {
  readonly element: HTMLElement;
  update(state: Snapshot, event: StoreEvent | null): void;
}

/**
 * Schermata di gioco: header, griglia 5×5, barra inferiore.
 * Ridisegna le celle solo quando cambia la carta; per i tap aggiorna gli attributi.
 */
export function createGameView(options: GameViewOptions): GameView {
  const section = el('section');

  const header = el('header', 'game__header');
  const top = el('div', 'game__top');
  const title = el('h1', 'game__title', 'CORPORATE BINGO');
  const menu = el('button', 'icon-btn', '⋯');
  menu.type = 'button';
  menu.setAttribute('aria-label', 'Apri il pannello azioni');
  menu.setAttribute('aria-haspopup', 'dialog');
  menu.addEventListener('click', options.onMenu);
  top.append(title, menu);

  const codeChip = el('button', 'code-chip');
  codeChip.type = 'button';
  codeChip.setAttribute('aria-label', 'Copia il codice della carta');
  const codeText = el('span', 'code-chip__text', '');
  codeChip.append(codeText);
  codeChip.addEventListener('click', options.onCopyCode);

  header.append(top, codeChip);

  const main = el('main', 'game__main');
  const board = el('div', 'board');
  board.setAttribute('role', 'grid');
  board.setAttribute('aria-rowcount', String(ROWS));
  board.setAttribute('aria-colcount', String(COLUMNS));
  board.setAttribute('aria-label', 'Cartella del bingo');

  const grid = el('div', 'board__grid');
  const linesLayer = el('div', 'board__lines');
  linesLayer.setAttribute('aria-hidden', 'true');
  board.append(grid, linesLayer);
  main.append(board);

  const bar = el('footer', 'game__bar');
  const count = el('p', 'bar__count', `0/${WORD_TOTAL}`);
  count.setAttribute('aria-live', 'polite');
  const badge = el('p', 'bar__bingo', 'BINGO ×1');
  badge.setAttribute('aria-live', 'polite');
  badge.hidden = true;
  const copyResult = el('button', 'btn btn--small bar__copy', 'Copia risultato');
  copyResult.type = 'button';
  copyResult.addEventListener('click', options.onCopyResult);
  bar.append(count, badge, copyResult);

  section.append(header, main, bar);

  const cells = new Map<number, CellView>();
  const lineNodes = new Map<number, HTMLElement>();
  let renderedSeed: number | null = null;
  let entryTimer = 0;

  const makeCell = (cell: CardCell): CellView => {
    if (cell.kind === 'free') {
      const element = el('div', 'cell cell--free');
      element.setAttribute('role', 'gridcell');
      element.setAttribute('aria-disabled', 'true');
      element.setAttribute('aria-label', 'Casella libera');
      const free = el('span', 'cell__free', 'FREE');
      element.append(free);
      return { element, index: cell.index, label: 'Casella libera', text: null, isFree: true };
    }

    const word = cell.word;
    if (word === null) {
      throw new Error('Cella senza buzzword.');
    }

    const element = el('button', 'cell');
    element.type = 'button';
    element.setAttribute('role', 'gridcell');
    element.setAttribute('aria-pressed', 'false');
    element.setAttribute('aria-label', `${word.text}, non trovata`);
    element.dataset['cell'] = String(cell.index);

    const text = el('span', 'cell__text', word.text);
    const check = el('span', 'cell__check');
    check.setAttribute('aria-hidden', 'true');
    const sparks = el('span', 'cell__sparks');
    sparks.setAttribute('aria-hidden', 'true');
    for (let index = 0; index < 8; index += 1) {
      sparks.append(el('i', ''));
    }

    element.append(text, check, sparks);
    element.addEventListener('click', () => {
      options.onToggle(cell.index);
    });

    return { element, index: cell.index, label: word.text, text, isFree: false };
  };

  const renderCard = (card: Card): void => {
    clear(grid);
    cells.clear();
    for (const node of lineNodes.values()) {
      node.remove();
    }
    lineNodes.clear();

    for (let row = 0; row < ROWS; row += 1) {
      const rowNode = el('div', 'board__row');
      rowNode.setAttribute('role', 'row');
      for (let column = 0; column < COLUMNS; column += 1) {
        const index = row * COLUMNS + column;
        const cell = card.cells[index];
        if (cell === undefined) {
          continue;
        }
        const view = makeCell(cell);
        view.element.style.setProperty('--cell-index', String(index));
        view.element.addEventListener('animationend', () => {
          view.element.classList.remove('is-popping', 'is-bursting', 'is-unpopping');
        });
        rowNode.append(view.element);
        cells.set(index, view);
      }
      grid.append(rowNode);
    }
  };

  const playEntry = (): void => {
    window.clearTimeout(entryTimer);
    board.classList.remove('is-entering');
    void board.offsetWidth;
    board.classList.add('is-entering');
    entryTimer = window.setTimeout(() => {
      board.classList.remove('is-entering');
    }, 900);
  };

  const measureContext = document.createElement('canvas').getContext('2d');

  /**
   * Rimpicciolisce il testo delle celle finché la parola più lunga entra senza
   * essere spezzata: il font non si taglia mai con l'ellissi, come richiesto.
   */
  const fitCells = (): void => {
    for (const view of cells.values()) {
      const text = view.text;
      if (text === null) {
        continue;
      }
      text.style.removeProperty('font-size');
      const box = view.element.getBoundingClientRect();
      const maxWidth = box.width - 8;
      const maxHeight = box.height - 8;
      if (maxWidth <= 0 || maxHeight <= 0) {
        continue;
      }
      const computed = window.getComputedStyle(text);
      const initial = Number.parseFloat(computed.fontSize);
      if (!Number.isFinite(initial)) {
        continue;
      }

      let longest = '';
      for (const word of view.label.split(/\s+/)) {
        if (word.length > longest.length) {
          longest = word;
        }
      }
      const fitsWord = (size: number): boolean => {
        if (measureContext === null) {
          return true;
        }
        measureContext.font = `${computed.fontWeight} ${size}px ${computed.fontFamily}`;
        return measureContext.measureText(longest).width <= maxWidth;
      };

      let size = initial;
      while (size > 8.5 && !fitsWord(size)) {
        size -= 0.5;
      }
      text.style.fontSize = `${size}px`;

      let guard = 0;
      while (guard < 24 && size > 8.5 && text.getBoundingClientRect().height > maxHeight + 0.5) {
        size -= 0.5;
        text.style.fontSize = `${size}px`;
        guard += 1;
      }
    }
  };

  const positionLines = (): void => {
    for (const [lineIndex, node] of lineNodes) {
      const line = LINES[lineIndex];
      if (line === undefined) {
        continue;
      }
      const firstIndex = line[0];
      const lastIndex = line[line.length - 1];
      if (firstIndex === undefined || lastIndex === undefined) {
        continue;
      }
      const first = cells.get(firstIndex);
      const last = cells.get(lastIndex);
      if (first === undefined || last === undefined) {
        continue;
      }
      const size = first.element.offsetWidth;
      const startX = first.element.offsetLeft + size / 2;
      const startY = first.element.offsetTop + size / 2;
      const endX = last.element.offsetLeft + last.element.offsetWidth / 2;
      const endY = last.element.offsetTop + last.element.offsetHeight / 2;
      const length = Math.hypot(endX - startX, endY - startY);
      const angle = (Math.atan2(endY - startY, endX - startX) * 180) / Math.PI;
      const width = length + size + 2;
      const height = size + 2;
      node.style.width = `${width}px`;
      node.style.height = `${height}px`;
      node.style.left = `${(startX + endX) / 2 - width / 2}px`;
      node.style.top = `${(startY + endY) / 2 - height / 2}px`;
      node.style.transform = `rotate(${angle}deg)`;
    }
  };

  const updateLines = (indexes: readonly number[]): void => {
    const wanted = new Set(indexes);
    for (const [index, node] of lineNodes) {
      if (!wanted.has(index)) {
        node.remove();
        lineNodes.delete(index);
      }
    }
    for (const index of indexes) {
      if (!lineNodes.has(index)) {
        const node = el('span', 'glow-line');
        linesLayer.append(node);
        lineNodes.set(index, node);
      }
    }
    positionLines();
  };

  const animateCell = (index: number, selected: boolean): void => {
    const view = cells.get(index);
    if (view === undefined) {
      return;
    }
    if (selected) {
      replayClass(view.element, 'is-popping');
      replayClass(view.element, 'is-bursting');
    } else {
      replayClass(view.element, 'is-unpopping');
    }
  };

  board.addEventListener('keydown', (event) => {
    if (!(event.target instanceof HTMLElement)) {
      return;
    }
    const raw = event.target.dataset['cell'];
    if (raw === undefined) {
      return;
    }
    const index = Number.parseInt(raw, 10);
    let next = index;
    if (event.key === 'ArrowRight') {
      next = index + 1;
    } else if (event.key === 'ArrowLeft') {
      next = index - 1;
    } else if (event.key === 'ArrowDown') {
      next = index + 5;
    } else if (event.key === 'ArrowUp') {
      next = index - 5;
    } else if (event.key === 'Home') {
      next = 0;
    } else if (event.key === 'End') {
      next = 24;
    } else {
      return;
    }
    event.preventDefault();
    if (next === FREE_INDEX) {
      next += event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 1;
    }
    if (next < 0 || next > 24) {
      return;
    }
    const target = cells.get(next);
    if (target !== undefined && !target.isFree) {
      target.element.focus();
    }
  });

  let frame = 0;
  const relayout = (): void => {
    window.cancelAnimationFrame(frame);
    frame = window.requestAnimationFrame(() => {
      fitCells();
      positionLines();
    });
  };

  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(relayout);
    observer.observe(board);
  }
  window.addEventListener('resize', relayout, { passive: true });

  const update = (state: Snapshot, event: StoreEvent | null): void => {
    const card = state.card;
    if (card === null) {
      return;
    }
    if (renderedSeed !== card.seed) {
      renderCard(card);
      renderedSeed = card.seed;
      playEntry();
      relayout();
    }

    for (const view of cells.values()) {
      if (view.isFree) {
        continue;
      }
      const found = isCellFound(view.index, state.mask);
      view.element.classList.toggle('is-found', found);
      view.element.setAttribute('aria-pressed', found ? 'true' : 'false');
      view.element.setAttribute('aria-label', `${view.label}, ${found ? 'trovata' : 'non trovata'}`);
    }

    codeText.textContent = state.code ?? '';
    count.textContent = `${state.foundCount}/${WORD_TOTAL}`;
    badge.hidden = state.bingoCount === 0;
    badge.textContent = `BINGO ×${state.bingoCount}`;
    updateLines(state.completedLines);

    if (event !== null && (event.type === 'toggle' || event.type === 'bingo')) {
      animateCell(event.cell, event.type === 'bingo' ? true : event.selected);
    }
  };

  return { element: section, update };
}
