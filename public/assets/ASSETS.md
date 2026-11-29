# Asset grafici

Sono tutti **opzionali**: se un file manca il sito usa i fallback CSS e non produce
richieste rotte. La disponibilità è decisa a build time da `vite.config.ts`; dopo aver
aggiunto o sostituito un file serve un nuovo `npm run dev` o `npm run build`.

| File | Uso | Formato | Note |
|---|---|---|---|
| `bg-aurora.webp` | sfondo start screen e app | 1440×2560, WebP q80 | scuro al centro-alto, testo bianco leggibile |
| `badge-title.png` | piastra dietro il titolo | 1200×600, PNG alpha | nessun testo dentro l'immagine |
| `cell-texture.webp` | texture celle | 512×512, WebP q80 | tileable, bassissimo contrasto |
| `trophy-bingo.png` | celebrazione | 1024×1024, PNG alpha | centrato, margine trasparente ampio |
| `spark-particles.png` | sprite particelle | 512×512, PNG alpha | griglia 4×4 di 16 particelle |
| `noise.png` | grana overlay | 256×256, PNG alpha | tileable, opacità d'uso 4–6% |
| `icon-192.png` | PWA | 192×192, PNG | icona app |
| `icon-512.png` | PWA | 512×512, PNG | icona app, anche maskable |
| `apple-touch-icon.png` | iOS | 180×180, PNG | icona home screen |

## Stato nel repo

Tutti presenti e già normalizzati alle misure della tabella con
`python scripts/prepare-assets.py`. I PNG con alpha (badge, trofeo, sprite) sono a palette
per stare sotto i 400 KB per raster; lo sfondo e la texture sono WebP q80.

Le icone sono ricavate dal foglio `design/icon-sheet.png` (fornito come immagine unica con
tre misure): è stato ritagliato il quadrato grande, lo sfondo bianco è diventato blu notte
e sono state generate le tre dimensioni. Per sostituirle basta rimpiazzare i tre file.

`icon-512.png` e `icon-192.png` sono dichiarate nel manifest con `purpose: "any maskable"`:
l'icona è full-bleed e il glifo resta dentro la zona sicura.
