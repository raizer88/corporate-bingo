export const TAP_PATTERN = 8;
export const BINGO_PATTERN: readonly number[] = [0, 60, 40, 60, 40, 140];

export interface Haptics {
  tap(): void;
  bingo(): void;
}

/** Vibrazione con guardia: su iOS e sui browser senza API non succede nulla. */
export function createHaptics(isEnabled: () => boolean): Haptics {
  const vibrate = (pattern: number | number[]): void => {
    if (!isEnabled()) {
      return;
    }
    if (typeof navigator.vibrate !== 'function') {
      return;
    }
    // Senza attivazione utente il browser blocca la vibrazione e scrive un errore
    // in console: la chiamata va evitata, non solo ignorata.
    const activation = (
      navigator as unknown as { userActivation?: { readonly isActive?: boolean } }
    ).userActivation;
    if (activation !== undefined && activation.isActive === false) {
      return;
    }
    try {
      navigator.vibrate(pattern);
    } catch {
      // Alcuni browser lanciano se la pagina non ha avuto un gesto utente.
    }
  };

  return {
    tap(): void {
      vibrate(TAP_PATTERN);
    },
    bingo(): void {
      vibrate([...BINGO_PATTERN]);
    },
  };
}
