# Decisioni

Scelte fatte dove la specifica lasciava libertà, con il motivo. Una riga per decisione.

## Stack e toolchain

- **Versioni**: Vite 8.4.0, TypeScript 7.0.2, Vitest 5.1.2, `vite-plugin-pwa` 2.0.0 (le
  ultime disponibili al momento dell'installazione); `.nvmrc` fissa Node 22 per Cloudflare.
- **Verifica locale con Node 26.13**: `fnm install 22` è stato bloccato dall'ambiente,
  quindi test e build sono stati eseguiti con il Node 26 già presente; il codice usa solo
  API standard ES2022 e la CI usa Node 22.
- **Niente `@types/node`**: non è fra le dipendenze ammesse; `shims.d.ts` dichiara solo
  `existsSync` e `join` usati da `vite.config.ts`.
- **CSS unico**: i cinque fogli sono importati da `src/main.ts` e Vite li bundla in un solo
  file; nessun `<link>` manuale nell'HTML.
- **Nessuna dipendenza a runtime**: né framework, né librerie di animazione, né font da CDN.

## Dati e dominio

- **Tutte le buzzword sono di 2–3 parole**, come chiede la §4 (e la §13.7). Le àncore di
  una sola parola (`Sinergia`, `Roadmap`, …) sono rese con formule di due parole; `KPI`
  resta maiuscolo.
- **`Digital transformation` sostituito con `Digital mindset`**: la parola più lunga
  (14 caratteri) non entrava in una cella da ~65 px senza ridurre il font sotto la
  leggibilità.
- **La validazione del CSV controlla anche 2–3 parole per riga**, oltre ai controlli
  elencati nella §4.1: evita che una modifica al file rompa il layout delle celle.
- **Codice canonico lungo 18 caratteri con i trattini** (`CB1-XXXXXX-YYYYY-Z`): 15
  caratteri di contenuto più tre separatori.
- **Il parser accetta anche un URL completo** che contiene `#c=…`, non solo il codice:
  comodo quando si incolla il link invece del codice.
- **Checksum calcolato sui soli 11 caratteri di payload**, come da specifica; il prefisso
  `CB1` non entra nel calcolo.
- **La maschera decodificata viene rifiutata se supera i 24 bit** (un quinto carattere
  base32 può valere 25 bit).
- **L'hash `#c=` viene consumato e rimosso dall'URL** con `history.replaceState` dopo
  l'avvio: se restasse, un reload darebbe precedenza al codice vecchio rispetto alle
  selezioni salvate. Il link condivisibile resta disponibile col pulsante «Copia link».
- **Nessun aggiornamento automatico dell'hash a ogni tap**: l'URL resta pulito e la verità
  è `localStorage`.
- **`cb.v1.settings` è letta e riscritta ma senza interruttore in UI**: la §6.2 non prevede
  un comando per la vibrazione. Il default è `{ "haptics": true }`.

## Asset

- **Scoperta degli asset a build time**, con un plugin Vite che genera
  `virtual:asset-manifest` leggendo `public/assets/`: niente richieste HEAD all'avvio,
  niente 404 in console, e offline gli asset restano perché sono nel precache. Dopo aver
  aggiunto un file serve un nuovo build/dev.
- **Fallback verificabile**: `vite build --mode no-assets --outDir dist-noassets` genera
  una variante senza asset, usata dal controllo browser per provare i fallback CSS.
- **Asset normalizzati alle misure della §10 e compressi sotto i 400 KB**: WebP q80 per
  sfondo e texture, PNG a palette con alpha per badge, trofeo e sprite. Le dimensioni
  originali generate (fino a 3,4 MB e 1254 px) non rispettavano né il budget né la tabella.
- **Icone ricavate dal foglio fornito** (`design/icon-sheet.png`): ritagliata l'icona
  grande, riempito di blu notte lo sfondo bianco e generati 512/192/180 px. È un'icona
  full-bleed, adatta anche a `maskable`.
- **`scripts/make-icons.mjs` resta come fallback**: se le icone mancano scrive dei
  placeholder PNG validi senza dipendenze.
- **La texture delle celle è un overlay all'8% in `soft-light`**: il file è un'immagine
  opaca, usata come `background-image` avrebbe coperto il fondo scuro rendendo le celle
  grigie.
- **Velo dietro la griglia** (`::before` con blur) per staccare le celle dallo sfondo
  aurora e garantire contrasto.
- **`maximumFileSizeToCacheInBytes` a 4 MB**: rete di sicurezza perché un asset sostituito
  a mano non faccia fallire la build; gli asset del progetto stanno comunque sotto 400 KB.

## Interfaccia

- **Il font display è caricato con `FontFace` solo se il file esiste**, senza `@font-face`
  che produrrebbe un 404: con `public/fonts/` vuota resta lo stack di sistema.
- **Testo delle celle adattivo**: si misura con canvas la parola più lunga e si riduce il
  font fino a 8,5 px, senza ellissi né tagli; `hyphens: auto` interviene solo se serve.
- **Toast in alto quando il pannello codice è aperto** (`body:has(.sheet.is-open)`): in
  basso finirebbe sopra «Nuova carta». Negli altri casi resta in basso come da specifica.
- **Celebrazione con pannello di vetro**: BINGO lettera per lettera, trofeo, contatore e
  riga; con `prefers-reduced-motion` restano solo fade, `BINGO ×N` e la riga (niente
  lettere animate, trofeo o particelle).
- **Particelle canvas**: 120, con sprite 4×4 `spark-particles.png` se presente, altrimenti
  cerchi luminosi. Nessuna immagine `<img>` decorativa.
- **Vibrazione protetta da `navigator.userActivation`**: senza un gesto utente Chrome
  blocca `vibrate` e scrive un errore in console; la chiamata viene saltata.
- **Registrazione del service worker a mano** in `main.ts` (`injectRegister: null`) per non
  avere script inline e poter tenere `script-src 'self'` nella CSP.
- **CSP in meta** con `default-src 'self'`, `img-src 'self' data:`, `style-src` con
  `unsafe-inline` (necessario per gli stili impostati via DOM), `worker-src 'self'`.
- **`script-src` include `'unsafe-inline'`**: Cloudflare inietta in ogni HTML lo script
  inline di JavaScript Detections (attivo con Bot Fight Mode); con la CSP stretta veniva
  bloccato e la console mostrava un errore a ogni caricamento. Il sito non inserisce mai
  HTML dinamico (solo `textContent`), quindi il rischio pratico è nullo; l'alternativa era
  disattivare JavaScript Detections a livello di zona.
- **Nessun audio** e nessun file audio, come richiesto.

## Verifica

- **6 file di test, 63 test**: i 5 richiesti più `tests/store.test.ts` (persistenza, eventi
  bingo, codice non valido, storage assente).
- **`scripts/browser-check.mjs`**: verifica end-to-end via Chrome DevTools Protocol (62
  controlli: flussi, aria, due contesti, offline, reduced motion, dimensioni). Le
  schermate non sono committate, finiscono in `.tmp-preview/`.
- **Repo pubblicato**: `https://github.com/raizer88/corporate-bingo` su `main`; la CI ha
  girato verde su Node 22 (`npm ci`, test, build).
- **Deploy live**: `https://corporate-bingo.raizer.top` (Cloudflare). HTTP non redirige
  ancora a HTTPS: va attivato *Always Use HTTPS* nella zona, altrimenti la PWA non parte
  da un URL `http://`.
