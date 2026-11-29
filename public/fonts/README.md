# Font opzionale

Se metti qui un file chiamato esattamente `SpaceGrotesk-Variable.woff2` (font variabile
Space Grotesk, licenza SIL OFL), il sito lo usa per titoli e testi display: all'avvio il
font viene verificato con una richiesta `HEAD` e caricato con `FontFace` solo se esiste.

Se il file non c'è, non succede nulla: il sito usa lo stack di sistema
(`system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`) e non produce richieste fallite
in console. Non serve toccare il CSS.
