# Corporate Bingo

Sito statico per la plenaria aziendale: una cartella 5×5 con 24 buzzword e il centro
libero. Tocchi le buzzword che senti, cinque di fila e hai fatto bingo.

- 100% statico: niente backend, account, cookie, analytics o richieste esterne.
- Mobile-first, installabile come PWA e funzionante offline dopo il primo caricamento.
- Carta deterministica: stesso codice ⇒ stesse buzzword nelle stesse posizioni, su
  qualunque telefono.
- Zero dipendenze a runtime: solo Vite, TypeScript, Vitest e `vite-plugin-pwa` in sviluppo.

## Requisiti

- Node 22 (vedi `.nvmrc`). In locale basta un Node ≥ 22.12; la build su Cloudflare usa
  `NODE_VERSION = 22`.
- npm.

## Avvio in locale

```bash
npm ci
npm run dev
```

Apri l'URL che stampa Vite (di norma `http://localhost:5173`).

Altri comandi:

```bash
npm run test        # Vitest in watch
npm run test:run    # Vitest una volta sola
npm run build       # tsc --noEmit && vite build
npm run preview     # serve dist/ in locale
```

## Come funziona

- `public/buzzwords.csv` viene letto **a runtime** con
  `new URL('buzzwords.csv', document.baseURI)`: correggere una buzzword non richiede
  ricompilare e il sito funziona anche servito da una sottocartella.
- La carta si costruisce da un seed a 30 bit con `mulberry32` + Fisher–Yates: la logica
  sta in `src/core/card.ts` ed è coperta da test con un vettore fissato.
- Il codice della carta (`CB1-XXXXXX-YYYYY-Z`) contiene seed e selezioni. Copiandolo o
  condividendo il link `…/#c=CB1-…` si ritrova la stessa partita su un altro telefono.
- Lo stato vive in `src/core/store.ts` (unico punto di verità) e viene salvato in
  `localStorage` con tre chiavi: `cb.v1.code`, `cb.v1.onboarded`, `cb.v1.settings`.
- All'avvio un `#c=` valido ha la precedenza sullo storage. Dopo la lettura l'hash viene
  tolto dall'URL, così un reload non riporta mai selezioni vecchie.
- Senza `localStorage` (navigazione privata) il gioco funziona comunque, senza persistenza.

## Modificare le buzzword

Il CSV ha esattamente 50 righe di dati, id da 1 a 50, testo di 2–3 parole e massimo 22
caratteri, nessun duplicato (nemmeno dopo normalizzazione: minuscole, accenti rimossi,
spazi compattati).

```csv
id,testo
1,Sinergia trasversale
2,Roadmap chiara
```

La validazione è in `src/core/csv.ts`: se il file non rispetta le regole il sito mostra
«Il file delle buzzword non è valido: …» con il motivo e non entra in partita. I test in
`tests/csv.test.ts` controllano anche il CSV incluso nel sito.

## Modificare i testi

I testi dell'interfaccia stanno nei moduli `src/ui/*.ts` (`start.ts`, `onboarding.ts`,
`board.ts`, `sheet.ts`, `celebration.ts`) e in `index.html` per i meta tag. Non ci sono
sistemi di traduzione: sono stringhe italiane da modificare a mano.

## Asset grafici

Tutti gli asset sono **opzionali** e vivono in `public/assets/` con nomi fissi
(vedi `public/assets/ASSETS.md`). La disponibilità viene decisa **a build time** da un
plugin in `vite.config.ts`: se un file manca, il sito usa i fallback CSS e non produce
richieste rotte né errori in console. Per questo, dopo aver aggiunto o sostituito un
asset, serve un nuovo `npm run dev` / `npm run build` (non basta ricaricare la pagina).

Consigli:

- Rigenera i file con `python scripts/prepare-assets.py` (richiede Pillow): ridimensiona
  alle misure della specifica, comprime sotto i 400 KB per raster e ricava le icone PWA
  dal foglio `design/icon-sheet.png`.
- Se non hai le icone, `node scripts/make-icons.mjs` scrive dei placeholder PNG validi.
  Vanno sostituiti con l'icona vera prima del deploy.
- Il font display è opzionale: metti `public/fonts/SpaceGrotesk-Variable.woff2` e viene
  caricato con `FontFace`; senza quel file resta lo stack di sistema.

## PWA e offline

`vite-plugin-pwa` genera il service worker in `dist/sw.js` con precache di HTML, JS, CSS,
CSV, manifest, icone e asset. `navigateFallback: 'index.html'` serve l'app anche offline.
Il service worker si registra solo in produzione (`src/main.ts`), quindi in `npm run dev`
non c'è cache.

Per provare l'offline: `npm run build && npm run preview`, apri il sito, ricarica una volta
(per essere controllato dal service worker), poi attiva Offline nelle DevTools e ricarica.

## Struttura

```
src/
  core/    dominio puro e testabile (csv, rng, card, codec, lines, store)
  ui/      tutto il codice che tocca il DOM
  styles/  token, base, layout, board, motion
tests/     test Vitest della logica pura
public/    CSV, manifest, icone, asset opzionali, font opzionale
scripts/   utility di sviluppo (icone, preparazione asset, verifica browser)
```

## Verifica end-to-end (opzionale)

Con `npm run preview` attivo su `http://127.0.0.1:4173` e un Chrome headless avviato con
`--remote-debugging-port=9222`:

```bash
node scripts/browser-check.mjs
```

Controlla in un browser reale: flusso start → onboarding → griglia, bingo e glow,
deselezione, copia del risultato, pannello codice (codice valido e non valido), reload con
storage, apertura da link condiviso in un secondo contesto, nuova carta, gestione di
`prefers-reduced-motion` e gioco offline con service worker. Le schermate finiscono in
`.tmp-preview/bingo-shots/`. Serve Chrome con accesso alla rete locale; lo script non fa
parte della build.

## Deploy su Cloudflare Pages

Il repository è pronto: `.github/workflows/ci.yml` esegue test e build a ogni push; il
deploy lo fa Cloudflare Pages dal repository.

1. **Repo GitHub** — crea un repository **pubblico** `corporate-bingo` (senza README né
   licenza) e pusha il progetto su `main`:

   ```bash
   git init -b main
   git add -A
   git commit -m "Corporate Bingo: sito statico"
   git remote add origin https://github.com/raizer88/corporate-bingo.git
   git push -u origin main
   ```

2. **Cloudflare Pages** — dashboard Cloudflare → *Workers & Pages* → *Create* → *Pages*
   → *Connect to Git*, autorizza GitHub e scegli `corporate-bingo`.
   - Framework preset: **Vite**
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Environment variable: `NODE_VERSION = 22`

3. **Dominio** — nel progetto Pages → *Custom domains* → *Set up a domain* →
   `corporate-bingo.raizer.top` (dominio usato per questo deploy; la specifica indicava
   `bingo.raizer.top`). Con `raizer.top` su Cloudflare viene creato un CNAME verso
   `corporate-bingo.pages.dev`, proxy attivo e certificato gestito. Attendi lo stato
   *Active* e verifica:

   ```bash
   curl -sI https://corporate-bingo.raizer.top | head -n 5
   ```

   Deve rispondere `200`; il protocollo mostrato dipende dal client (Cloudflare serve
   anche HTTP/2 e HTTP/3).

   Attiva anche **SSL/TLS → Edge Certificates → Always Use HTTPS**: senza quel redirect
   la versione `http://` risponde 200 e il service worker (quindi la PWA offline) non
   parte, perché richiede un contesto sicuro.

4. **Alternativa via CLI**:

   ```bash
   npm run build
   npx wrangler pages deploy dist --project-name corporate-bingo
   ```

5. **Dopo il deploy** — prova sul telefono: apri `https://corporate-bingo.raizer.top`,
   gioca, copia il codice, apri il link su un secondo dispositivo e confronta le griglie.
   Se non coincidono, il problema è nell'algoritmo della carta o nel codec, non nel deploy.

## Budget

JS + CSS minificati stanno sotto i 20 KB gzip; nessun raster supera i 400 KB. Il report
delle dimensioni esce da `npm run build`.
