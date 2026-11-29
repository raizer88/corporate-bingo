import type { Snapshot } from '../core/store';
import { el, trapTabKey } from './dom';

export interface CodeSheetOptions {
  readonly onCopyCode: () => void;
  readonly onCopyLink: () => void;
  readonly onApplyCode: (raw: string) => boolean;
  readonly onNewCard: () => void;
}

export interface CodeSheet {
  open(): void;
  close(): void;
  update(state: Snapshot): void;
}

/** Pannello "La tua carta": codice, copia, apertura di un codice altrui, nuova carta. */
export function createCodeSheet(host: HTMLElement, options: CodeSheetOptions): CodeSheet {
  const root = el('div', 'sheet');
  const backdrop = el('div', 'sheet__backdrop');
  backdrop.setAttribute('aria-hidden', 'true');

  const panel = el('div', 'sheet__panel');
  panel.tabIndex = -1;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-labelledby', 'sheet-title');

  const head = el('header', 'sheet__head');
  const title = el('h2', 'sheet__title', 'La tua carta');
  title.id = 'sheet-title';
  const closeButton = el('button', 'icon-btn sheet__close', '×');
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', 'Chiudi');
  head.append(title, closeButton);

  const body = el('div', 'sheet__body');

  const codeNode = el('p', 'sheet__code', '');
  codeNode.setAttribute('aria-label', 'Codice della carta');

  const actions = el('div', 'sheet__actions');
  const copyCode = el('button', 'btn btn--small', 'Copia codice');
  copyCode.type = 'button';
  const copyLink = el('button', 'btn btn--small', 'Copia link');
  copyLink.type = 'button';
  actions.append(copyCode, copyLink);

  const hint = el(
    'p',
    'sheet__hint',
    'Incolla questo codice in «Ho un codice» per rigenerare la stessa cartella con le stesse caselle.',
  );

  const form = el('form', 'sheet__form');
  const label = el('label', 'field__label', 'Inserisci un codice');
  label.setAttribute('for', 'code-input');
  const fieldRow = el('div', 'field__row');
  const input = el('input', 'field__input');
  input.id = 'code-input';
  input.type = 'text';
  input.name = 'code';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('autocapitalize', 'characters');
  input.setAttribute('inputmode', 'text');
  input.placeholder = 'CB1-…';
  const submit = el('button', 'btn btn--small btn--primary', 'Apri');
  submit.type = 'submit';
  fieldRow.append(input, submit);
  form.append(label, fieldRow);

  const newCard = el('button', 'btn btn--danger btn--block sheet__new', 'Nuova carta');
  newCard.type = 'button';

  body.append(codeNode, actions, hint, form, newCard);
  panel.append(head, body);

  const confirm = el('div', 'confirm');
  confirm.hidden = true;
  const confirmBackdrop = el('div', 'confirm__backdrop');
  confirmBackdrop.setAttribute('aria-hidden', 'true');
  const confirmPanel = el('div', 'confirm__panel');
  confirmPanel.setAttribute('role', 'alertdialog');
  confirmPanel.setAttribute('aria-modal', 'true');
  confirmPanel.setAttribute('aria-labelledby', 'confirm-text');
  const confirmText = el(
    'p',
    'confirm__text',
    'Vuoi una carta nuova? Quelle selezioni andranno perse.',
  );
  confirmText.id = 'confirm-text';
  const confirmActions = el('div', 'confirm__actions');
  const cancel = el('button', 'btn btn--ghost', 'Annulla');
  cancel.type = 'button';
  const accept = el('button', 'btn btn--danger', 'Sì, nuova carta');
  accept.type = 'button';
  confirmActions.append(cancel, accept);
  confirmPanel.append(confirmText, confirmActions);
  confirm.append(confirmBackdrop, confirmPanel);

  root.append(backdrop, panel, confirm);
  host.append(root);

  let isOpen = false;
  let lastFocus: HTMLElement | null = null;

  const hideConfirm = (): void => {
    confirm.hidden = true;
  };

  const showConfirm = (): void => {
    confirm.hidden = false;
    cancel.focus({ preventScroll: true });
  };

  const close = (): void => {
    if (!isOpen) {
      return;
    }
    isOpen = false;
    hideConfirm();
    root.classList.remove('is-open');
    if (lastFocus !== null) {
      lastFocus.focus({ preventScroll: true });
      lastFocus = null;
    }
  };

  const open = (): void => {
    if (isOpen) {
      return;
    }
    isOpen = true;
    lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    root.classList.add('is-open');
    panel.focus({ preventScroll: true });
  };

  closeButton.addEventListener('click', close);
  backdrop.addEventListener('click', close);
  confirmBackdrop.addEventListener('click', hideConfirm);
  cancel.addEventListener('click', hideConfirm);
  accept.addEventListener('click', () => {
    hideConfirm();
    close();
    options.onNewCard();
  });
  copyCode.addEventListener('click', options.onCopyCode);
  copyLink.addEventListener('click', options.onCopyLink);
  newCard.addEventListener('click', showConfirm);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const raw = input.value.trim();
    if (raw.length === 0) {
      input.focus();
      return;
    }
    if (options.onApplyCode(raw)) {
      input.value = '';
      close();
    }
  });

  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!confirm.hidden) {
        hideConfirm();
      } else {
        close();
      }
      return;
    }
    trapTabKey(confirm.hidden ? panel : confirmPanel, event);
  });

  return {
    open,
    close,
    update(state: Snapshot): void {
      const hasCard = state.card !== null;
      codeNode.textContent = state.code ?? '';
      codeNode.hidden = !hasCard;
      actions.hidden = !hasCard;
      hint.hidden = !hasCard;
      newCard.hidden = !hasCard;
      panel.dataset['empty'] = hasCard ? 'false' : 'true';
      if (!hasCard) {
        hideConfirm();
      }
    },
  };
}
