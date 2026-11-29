// Verifica end-to-end del sito con Chrome headless via CDP.
// Uso: avviare `npm run preview` su :4173 e Chrome headless con
// `--remote-debugging-port=9222`, poi `node scripts/browser-check.mjs`.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const CDP = process.env.CDP_URL ?? 'http://127.0.0.1:9222';
const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173/';
const OUT = resolve(process.env.OUT_DIR ?? 'C:/Users/panza/Downloads/bingo/.tmp-preview/bingo-shots');
const ORIGIN = new URL(BASE).origin;
const SITE = new URL(BASE);
const SITE_PATH = SITE.pathname.endsWith('/') ? SITE.pathname : `${SITE.pathname}/`;
const SITE_LINK = `${SITE.origin}${SITE_PATH}`;

mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const results = [];
const consoleErrors = [];
const badResponses = [];
const externalRequests = [];
let failed = 0;

function check(name, condition, detail = '') {
  results.push({ name, ok: Boolean(condition), detail });
  if (!condition) {
    failed += 1;
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    console.log(`ok    ${name}`);
  }
}

class Client {
  constructor(url, label) {
    this.url = url;
    this.label = label;
    this.id = 0;
    this.pending = new Map();
    this.handlers = new Map();
  }

  async open() {
    this.ws = new WebSocket(this.url);
    await new Promise((resolvePromise, rejectPromise) => {
      this.ws.onopen = resolvePromise;
      this.ws.onerror = rejectPromise;
    });
    this.ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const pending = this.pending.get(message.id);
        if (pending) {
          this.pending.delete(message.id);
          if (message.error) pending.reject(new Error(JSON.stringify(message.error)));
          else pending.resolve(message.result);
        }
        return;
      }
      for (const handler of this.handlers.get(message.method) ?? []) {
        handler(message.params);
      }
    };
  }

  on(method, handler) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(handler);
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolvePromise, rejectPromise) => {
      this.pending.set(id, { resolve: resolvePromise, reject: rejectPromise });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    this.ws.close();
  }
}

async function fetchJson(path) {
  const response = await fetch(`${CDP}${path}`);
  return response.json();
}

async function evaluate(client, expression) {
  const result = await client.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    const description = result.exceptionDetails.exception?.description ?? result.exceptionDetails.text;
    throw new Error(`ECCEZIONE JS: ${description}`);
  }
  return result.result.value;
}

async function waitFor(client, expression, label, timeout = 8000) {
  const started = Date.now();
  for (;;) {
    try {
      if (await evaluate(client, expression)) return true;
    } catch {
      // Durante un reload il contesto JS può sparire: si riprova.
    }
    if (Date.now() - started > timeout) throw new Error(`timeout: ${label}`);
    await sleep(100);
  }
}

async function screenshot(client, name) {
  const shot = await client.send('Page.captureScreenshot', { format: 'png' });
  const path = resolve(OUT, name);
  writeFileSync(path, Buffer.from(shot.data, 'base64'));
  return path;
}

async function click(client, selector) {
  const done = await evaluate(
    client,
    `(() => { const node = document.querySelector(${JSON.stringify(selector)}); if (!node) return false; node.click(); return true; })()`,
  );
  if (!done) throw new Error(`elemento non trovato: ${selector}`);
  await sleep(150);
}

function attachTracking(client) {
  client.on('Runtime.exceptionThrown', (params) => {
    consoleErrors.push({
      page: client.label,
      type: 'exception',
      text: params.exceptionDetails?.exception?.description ?? params.exceptionDetails?.text,
    });
  });
  client.on('Runtime.consoleAPICalled', (params) => {
    if (params.type === 'error' || params.type === 'assert') {
      consoleErrors.push({
        page: client.label,
        type: 'console',
        text: params.args.map((arg) => arg.value ?? arg.description ?? '').join(' '),
      });
    }
  });
  client.on('Log.entryAdded', (params) => {
    if (params.entry.level === 'error') {
      consoleErrors.push({ page: client.label, type: 'log', text: params.entry.text, url: params.entry.url });
    }
  });
  client.on('Network.responseReceived', (params) => {
    const url = params.response.url;
    if (!url.startsWith(ORIGIN) && !url.startsWith('data:')) {
      externalRequests.push({ page: client.label, url });
    }
    if (params.response.status >= 400) {
      badResponses.push({ page: client.label, status: params.response.status, url });
    }
  });
}

async function preparePage(client, mobile) {
  await client.send('Page.enable');
  await client.send('Runtime.enable');
  await client.send('Log.enable');
  await client.send('Network.enable');
  if (mobile) {
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  } else {
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });
  }
  attachTracking(client);
}

async function navigate(client, url) {
  await client.send('Page.navigate', { url });
  await waitFor(client, `document.readyState === 'complete'`, `load ${url}`);
}

async function newContextPage(browser, label, mobile) {
  const context = await browser.send('Target.createBrowserContext', {});
  const target = await browser.send('Target.createTarget', {
    url: 'about:blank',
    browserContextId: context.browserContextId,
    newWindow: true,
    width: 390,
    height: 844,
  });
  let page = null;
  for (let attempt = 0; attempt < 50 && page === null; attempt += 1) {
    const list = await fetchJson('/json/list');
    page = list.find((entry) => entry.id === target.targetId) ?? null;
    if (page === null) await sleep(100);
  }
  if (page === null) throw new Error('target non comparso');
  const client = new Client(page.webSocketDebuggerUrl, label);
  await client.open();
  await preparePage(client, mobile);
  client.browserContextId = context.browserContextId;
  client.targetId = target.targetId;
  return client;
}

async function words(client) {
  return evaluate(
    client,
    `Array.from(document.querySelectorAll('.cell:not(.cell--free) .cell__text')).map((node) => node.textContent)`,
  );
}

async function pressed(client) {
  return evaluate(
    client,
    `Array.from(document.querySelectorAll('button.cell')).map((node) => node.getAttribute('aria-pressed'))`,
  );
}

async function toastText(client) {
  return evaluate(client, `document.querySelector('.toast')?.textContent ?? ''`);
}

async function cellCount(client) {
  return evaluate(client, `document.querySelector('.bar__count')?.textContent ?? ''`);
}

async function code(client) {
  return evaluate(client, `document.querySelector('.code-chip__text')?.textContent ?? ''`);
}

async function badgeVisible(client) {
  return evaluate(client, `(() => { const badge = document.querySelector('.bar__bingo'); return Boolean(badge && !badge.hidden); })()`);
}

async function setInput(client, value) {
  await evaluate(
    client,
    `(() => {
      const input = document.querySelector('#code-input');
      input.value = ${JSON.stringify(value)};
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`,
  );
}

const browserVersion = await fetchJson('/json/version');
const browser = new Client(browserVersion.webSocketDebuggerUrl, 'browser');
await browser.open();

const main = await newContextPage(browser, 'main', true);
await navigate(main, BASE);
await waitFor(main, `document.querySelector('.screen--start.is-active') !== null`, 'start screen');
await sleep(700);

check(
  'start screen visibile',
  await evaluate(main, `document.querySelector('.screen--start.is-active') !== null`),
);
check(
  'meta: lang, title, robots, theme-color',
  await evaluate(
    main,
    `document.documentElement.lang === 'it' && document.title === 'Corporate Bingo' && document.querySelector('meta[name="robots"]').content === 'noindex' && document.querySelector('meta[name="theme-color"]').content === '#07080E'`,
  ),
);
check(
  'copy di start letterale',
  await evaluate(
    main,
    `document.querySelector('.start__title').textContent === 'CORPORATE BINGO' && document.querySelector('.start__subtitle').textContent === 'La plenaria è lunga. La griglia è 5×5.' && document.querySelector('.start__micro').textContent === 'Tocca le buzzword che senti. Cinque di fila e hai fatto bingo.' && document.querySelector('.start__footer').textContent === 'Edizione 2026'`,
  ),
);
check('titolo non clipping', await evaluate(main, `document.querySelector('.start__title').getBoundingClientRect().right <= innerWidth - 8`));
check(
  'asset presenti e applicati via CSS',
  await evaluate(
    main,
    `document.documentElement.classList.contains('has-aurora') && document.documentElement.classList.contains('has-badge') && getComputedStyle(document.body).backgroundImage.includes('bg-aurora.webp') && document.querySelector('.start__plate') !== null`,
  ),
);
await screenshot(main, 'mobile-start.png');

// Fallback CSS: solo se è stata costruita una variante senza asset e serve un
// secondo server (vedi README, `vite build --mode no-assets`).
if (process.env.FALLBACK_URL) {
  const fallback = await newContextPage(browser, 'fallback', true);
  await navigate(fallback, process.env.FALLBACK_URL);
  await waitFor(fallback, `document.querySelector('.screen--start.is-active') !== null`, 'fallback start');
  await sleep(500);
  check(
    'senza asset: fallback CSS, nessun asset applicato',
    await evaluate(
      fallback,
      `!document.documentElement.classList.contains('has-aurora') && !document.documentElement.classList.contains('has-badge') && getComputedStyle(document.body).backgroundImage.includes('radial-gradient')`,
    ),
  );
  check(
    'senza asset: layout e titolo integri',
    await evaluate(
      fallback,
      `(() => { const rect = document.querySelector('.start__title').getBoundingClientRect(); return rect.width > 200 && rect.right <= innerWidth - 8 && rect.height > 20; })()`,
    ),
  );
  check(
    'senza asset: nessuna <img> decorativa',
    await evaluate(fallback, `document.querySelectorAll('img').length === 0`),
  );
  await screenshot(fallback, 'mobile-fallback.png');
  await browser.send('Target.closeTarget', { targetId: fallback.targetId }).catch(() => undefined);
  fallback.close();
}

await click(main, '.start__actions .btn--primary');
await waitFor(main, `document.querySelector('.overlay--onboarding.is-open') !== null`, 'onboarding');
await sleep(250);
check(
  'onboarding slide 1',
  (await evaluate(main, `document.querySelector('.onboarding__text').textContent`)) ===
    'Tocca ogni buzzword che senti durante gli speech.',
);
check(
  'onboarding: Salta e Avanti',
  await evaluate(
    main,
    `document.querySelector('.onboarding__skip').textContent === 'Salta' && document.querySelector('.onboarding__next').textContent === 'Avanti' && document.querySelectorAll('.onboarding__dots span').length === 3`,
  ),
);
await screenshot(main, 'mobile-onboarding.png');

await click(main, '.onboarding__next');
check(
  'onboarding slide 2',
  (await evaluate(main, `document.querySelector('.onboarding__text').textContent`)) ===
    'Cinque di fila, in orizzontale, verticale o diagonale: BINGO.',
);
await click(main, '.onboarding__next');
check(
  'onboarding slide 3 + CTA',
  (await evaluate(main, `document.querySelector('.onboarding__text').textContent`)) ===
    'Il codice in alto salva carta e caselle. Incollalo su un altro telefono e ritrovi tutto.',
);
check(
  'onboarding ultima slide: Si comincia',
  (await evaluate(main, `document.querySelector('.onboarding__next').textContent`)) === 'Si comincia',
);
await click(main, '.onboarding__next');
await waitFor(main, `document.querySelector('.screen--game.is-active') !== null`, 'game screen');
await sleep(1000);

const codeA = await code(main);
check('codice canonico visibile', /^CB1-[0-9A-Z]{6}-[0-9A-Z]{5}-[0-9A-Z]$/.test(codeA), codeA);
check('24 celle + centro FREE', await evaluate(main, `document.querySelectorAll('.cell').length === 25 && document.querySelectorAll('.cell--free').length === 1 && document.querySelectorAll('.cell__free').length === 1`));
check(
  'centro non interattivo',
  await evaluate(
    main,
    `(() => { const center = document.querySelector('.cell--free'); return center.tagName === 'DIV' && center.getAttribute('aria-disabled') === 'true' && center.getAttribute('aria-label') === 'Casella libera'; })()`,
  ),
);
check(
  'griglia accessibile',
  await evaluate(
    main,
    `document.querySelector('.board').getAttribute('role') === 'grid' && document.querySelectorAll('.board__row[role="row"]').length === 5 && document.querySelectorAll('button.cell[role="gridcell"]').length === 24 && document.querySelectorAll('[aria-pressed="false"]').length === 24`,
  ),
);
check('contatore iniziale', (await cellCount(main)) === '0/24');
check('badge bingo nascosto', (await badgeVisible(main)) === false);
check(
  'label cella non trovata',
  await evaluate(main, `document.querySelector('button.cell').getAttribute('aria-label').endsWith(', non trovata')`),
);
await screenshot(main, 'mobile-game.png');

await evaluate(
  main,
  `(() => {
    window.__copied = [];
    try {
      Object.defineProperty(navigator.clipboard, 'writeText', {
        configurable: true,
        value: (text) => { window.__copied.push(String(text)); return Promise.resolve(); }
      });
      return 'spy';
    } catch (error) { return 'no-spy: ' + error.message; }
  })()`,
).then((value) => check('clipboard spiabile per la verifica', value === 'spy', String(value)));

for (const index of [0, 1, 2, 3]) {
  await click(main, `[data-cell="${index}"]`);
}
check('4 celle trovate senza bingo', (await cellCount(main)) === '4/24' && (await badgeVisible(main)) === false);
check(
  'cella trovata: aria-pressed e label',
  await evaluate(
    main,
    `(() => { const cell = document.querySelector('[data-cell="0"]'); return cell.getAttribute('aria-pressed') === 'true' && cell.getAttribute('aria-label').endsWith(', trovata'); })()`,
  ),
);

await click(main, `[data-cell="4"]`);
await waitFor(main, `document.querySelector('.celebration.is-open') !== null`, 'celebrazione');
await sleep(700);
check('celebrazione con BINGO ×1', (await evaluate(main, `document.querySelector('.celebration__count').textContent`)) === 'BINGO ×1');
check('badge BINGO ×1 nella barra', (await badgeVisible(main)) === true);
check(
  'linea completa: glow presente',
  await evaluate(main, `document.querySelectorAll('.glow-line').length === 1`),
);
await screenshot(main, 'mobile-bingo.png');
await sleep(1400);
await screenshot(main, 'mobile-bingo-count.png');
await sleep(1300);
check('celebrazione si chiude da sola', (await evaluate(main, `document.querySelector('.celebration.is-open') === null`)) === true);

// Seconda linea chiusa sulla stessa carta: colonna 0 con la riga 0 già piena.
for (const index of [5, 10, 15, 20]) {
  await click(main, `[data-cell="${index}"]`);
}
await waitFor(main, `document.querySelector('.celebration.is-open') !== null`, 'seconda celebrazione');
await sleep(300);
check(
  'seconda linea: BINGO ×2 e una sola celebrazione',
  (await evaluate(main, `document.querySelector('.celebration__count').textContent`)) === 'BINGO ×2' &&
    (await evaluate(main, `document.querySelector('.bar__bingo').textContent`)) === 'BINGO ×2',
);
await screenshot(main, 'mobile-bingo2.png');
await waitFor(main, `document.querySelector('.celebration.is-open') === null`, 'chiusura seconda celebrazione', 6000);

// Torna alla sola riga 0, poi rompila deselezionando una cella.
for (const index of [5, 10, 15, 20]) {
  await click(main, `[data-cell="${index}"]`);
}
check(
  'resta solo la prima linea: contatore 5/24 e badge ×1',
  (await cellCount(main)) === '5/24' && (await badgeVisible(main)) === true,
);

await click(main, `[data-cell="2"]`);
check('deseleziona: contatore scende e glow sparisce', (await cellCount(main)) === '4/24' && (await badgeVisible(main)) === false && (await evaluate(main, `document.querySelectorAll('.glow-line').length`)) === 0);

const selectedCode = await code(main);
await click(main, '.bar__copy');
await sleep(100);
const copied = await evaluate(main, `window.__copied ?? []`);
const resultText = Array.isArray(copied) ? copied[0] ?? '' : '';
check(
  'Copia risultato nel formato richiesto',
  resultText.startsWith('CORPORATE BINGO\n') &&
    resultText.includes(`Carta: ${selectedCode}`) &&
    resultText.includes('Trovate: 4/24 · BINGO ×0') &&
    resultText.split('\n')[4].split(' · ').length === 4 &&
    resultText.includes(`Rigioca la stessa carta: ${SITE_LINK}#c=${selectedCode}`),
  JSON.stringify(resultText.slice(0, 160)),
);

await click(main, '.game__top .icon-btn');
await waitFor(main, `document.querySelector('.sheet.is-open') !== null`, 'pannello codice');
await sleep(300);
const sheetInfo = await evaluate(
  main,
  `JSON.stringify({
    title: document.querySelector('.sheet__title').textContent,
    code: document.querySelector('.sheet__code').textContent,
    hint: document.querySelector('.sheet__hint').textContent
  })`,
);
check(
  'pannello codice: titolo, codice, hint',
  sheetInfo ===
    JSON.stringify({
      title: 'La tua carta',
      code: selectedCode,
      hint: 'Incolla questo codice in «Ho un codice» per rigenerare la stessa cartella con le stesse caselle.',
    }),
  sheetInfo,
);
check(
  'pannello codice: pulsanti',
  await evaluate(
    main,
    `document.querySelector('.sheet__actions .btn').textContent === 'Copia codice' && document.querySelectorAll('.sheet__actions .btn')[1].textContent === 'Copia link' && document.querySelector('.sheet__form .btn').textContent === 'Apri' && document.querySelector('.sheet__new').textContent === 'Nuova carta'`,
  ),
);
await screenshot(main, 'mobile-sheet.png');

await click(main, '.sheet__actions .btn');
await sleep(100);
check('toast copia codice', (await toastText(main)) === 'Copiato');

const beforeInvalid = await code(main);
await setInput(main, 'CB1-000000-00000-0');
await click(main, '.sheet__form .btn--primary');
await sleep(200);
check(
  'codice non valido: toast e stato invariato',
  (await toastText(main)) === 'Codice non valido' && (await code(main)) === beforeInvalid,
);
check('pannello resta aperto dopo codice errato', (await evaluate(main, `document.querySelector('.sheet.is-open') !== null`)) === true);

const currentCode = await code(main);
const second = await newContextPage(browser, 'second', true);
await navigate(second, `${BASE}#c=${currentCode}`);
await waitFor(second, `document.querySelector('.screen--game.is-active') !== null`, 'second: game da hash');
await sleep(800);
check(
  'secondo contesto: si entra in griglia senza onboarding',
  (await evaluate(second, `document.querySelector('.screen--game.is-active') !== null && document.querySelector('.overlay--onboarding.is-open') === null`)) === true,
);
check('secondo contesto: codice da hash', (await code(second)) === currentCode);
const wordsA = await words(main);
const wordsB = await words(second);
check('stesso codice ⇒ stesse 24 buzzword', JSON.stringify(wordsA) === JSON.stringify(wordsB));
check('stesso codice ⇒ stesse caselle', JSON.stringify(await pressed(main)) === JSON.stringify(await pressed(second)));
check(
  'hash consumato e rimosso dalla URL',
  (await evaluate(second, `location.hash === ''`)) === true,
  await evaluate(second, `location.hash`),
);
await screenshot(second, 'mobile-shared.png');
second.close();

await click(main, '.sheet__close');
await main.send('Page.reload');
await waitFor(main, `document.querySelector('.screen--game.is-active') !== null`, 'reload con storage');
await sleep(600);
check('reload senza hash: si entra direttamente in griglia', (await code(main)) === beforeInvalid);
check('reload senza hash: selezioni ripristinate', (await cellCount(main)) === '4/24');

// Accettazione 3: lo stesso codice, incollato dopo il reload, non cambia nulla.
await click(main, '.game__top .icon-btn');
await setInput(main, beforeInvalid);
await click(main, '.sheet__form .btn--primary');
await sleep(400);
check(
  'stesso codice dopo reload: stato identico',
  (await code(main)) === beforeInvalid &&
    (await cellCount(main)) === '4/24' &&
    (await toastText(main)) === 'Carta caricata' &&
    (await evaluate(main, `document.querySelector('.sheet.is-open') === null`)) === true,
);

await click(main, '.game__top .icon-btn');
await setInput(main, 'CB1-0J6HB7-ANANA-E');
await click(main, '.sheet__form .btn--primary');
await sleep(400);
check(
  'codice del collega: caricato con toast',
  (await code(main)) === 'CB1-0J6HB7-ANANA-E' && (await toastText(main)) === 'Carta caricata',
);
check('codice del collega: 12 selezioni', (await cellCount(main)) === '12/24');
check('pannello chiuso dopo codice valido', (await evaluate(main, `document.querySelector('.sheet.is-open') === null`)) === true);
await sleep(700);
await screenshot(main, 'mobile-colleague.png');

await click(main, '.game__top .icon-btn');
await click(main, '.sheet__new');
await waitFor(main, `document.querySelector('.confirm:not([hidden])') !== null`, 'conferma nuova carta');
check(
  'conferma nuova carta: testo letterale',
  (await evaluate(main, `document.querySelector('.confirm__text').textContent`)) ===
    'Vuoi una carta nuova? Quelle selezioni andranno perse.',
);
await screenshot(main, 'mobile-confirm.png');
await click(main, '.confirm__actions .btn--ghost');
check('Annulla chiude la conferma', (await evaluate(main, `document.querySelector('.confirm').hidden`)) === true && (await code(main)) === 'CB1-0J6HB7-ANANA-E');

await click(main, '.sheet__new');
await click(main, '.confirm__actions .btn--danger');
await sleep(500);
check(
  'nuova carta: codice diverso e selezioni azzerate',
  (await code(main)) !== 'CB1-0J6HB7-ANANA-E' && (await cellCount(main)) === '0/24',
);

await main.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
check('reduced motion attivo', (await evaluate(main, `matchMedia('(prefers-reduced-motion: reduce)').matches`)) === true);
for (const index of [0, 1, 2, 3]) {
  await click(main, `[data-cell="${index}"]`);
}
await click(main, `[data-cell="4"]`);
await waitFor(main, `document.querySelector('.celebration.is-open') !== null`, 'celebrazione reduced');
await sleep(400);
check(
  'reduced motion: niente lettere animate',
  (await evaluate(main, `document.querySelector('.celebration__word') && getComputedStyle(document.querySelector('.celebration__word')).display === 'none' && !document.querySelector('.celebration').classList.contains('is-letters')`)) === true,
);
check('reduced motion: BINGO ×1 resta leggibile', (await evaluate(main, `getComputedStyle(document.querySelector('.celebration__count')).opacity === '1'`)) === true);
await screenshot(main, 'mobile-reduced.png');
await click(main, '.celebration');
await main.send('Emulation.setEmulatedMedia', { features: [] });

await navigate(main, BASE);
await waitFor(main, `document.querySelector('.screen--game.is-active') !== null`, 'game per test offline');
const swState = await evaluate(
  main,
  `(async () => {
    if (!('serviceWorker' in navigator)) return 'no-sw';
    const registration = await navigator.serviceWorker.ready;
    return JSON.stringify({ active: Boolean(registration.active), controller: Boolean(navigator.serviceWorker.controller) });
  })()`,
);
check('service worker attivo', swState === '{"active":true,"controller":true}', String(swState));
const cachesBefore = await evaluate(main, `(async () => { const names = await caches.keys(); const cache = await caches.open(names[0]); const requests = await cache.keys(); return JSON.stringify(requests.map((request) => new URL(request.url).pathname)); })()`);
check(
  'precache contiene shell, CSV e manifest',
  typeof cachesBefore === 'string' && cachesBefore.includes('index.html') && cachesBefore.includes('/buzzwords.csv') && cachesBefore.includes('/manifest.webmanifest'),
  String(cachesBefore).slice(0, 200),
);

await main.send('Network.emulateNetworkConditions', {
  offline: true,
  latency: 0,
  downloadThroughput: 0,
  uploadThroughput: 0,
});
await main.send('Page.reload');
await waitFor(main, `document.querySelector('.screen--game.is-active') !== null`, 'offline reload', 10000);
await sleep(800);
check('offline: griglia e codice disponibili', (await code(main)).startsWith('CB1-') && (await cellCount(main)).endsWith('/24'));
check('offline: buzzword caricate dal precache', (await words(main)).length === 24);
await screenshot(main, 'mobile-offline.png');
await main.send('Network.emulateNetworkConditions', {
  offline: false,
  latency: 0,
  downloadThroughput: -1,
  uploadThroughput: -1,
});

await main.send('Emulation.setDeviceMetricsOverride', {
  width: 1280,
  height: 800,
  deviceScaleFactor: 1,
  mobile: false,
});
await main.send('Page.reload');
await waitFor(main, `document.querySelector('.screen--game.is-active') !== null`, 'desktop reload');
await sleep(800);
const boardWidth = await evaluate(main, `document.querySelector('.board').getBoundingClientRect().width`);
check('desktop: griglia limitata a 520px', boardWidth <= 520.5, String(boardWidth));
check('desktop: nessun overflow orizzontale', (await evaluate(main, `document.documentElement.scrollWidth <= innerWidth`)) === true);
await screenshot(main, 'desktop-game.png');

check(
  'nessuna richiesta esterna',
  externalRequests.filter((entry) => entry.page !== 'fallback').length === 0,
  JSON.stringify([...new Set(externalRequests.map((entry) => entry.url))].slice(0, 5)),
);
const unexpected404 = badResponses.filter(
  (entry) => entry.page !== 'fallback' && !/\/(assets|fonts)\/[^/]+$/.test(entry.url),
);
check('404 solo per asset opzionali', unexpected404.length === 0, JSON.stringify(unexpected404.slice(0, 5)));
const realConsoleErrors = consoleErrors.filter((entry) => entry.page !== 'fallback');
check(
  'nessun errore in console',
  realConsoleErrors.length === 0,
  JSON.stringify(realConsoleErrors.slice(0, 5)),
);

const report = {
  base: BASE,
  checks: results,
  failed,
  consoleErrors,
  badResponses: [...new Map(badResponses.map((entry) => [entry.url, entry])).values()],
  externalRequests: [...new Set(externalRequests.map((entry) => entry.url))],
};
writeFileSync(resolve(OUT, 'results.json'), JSON.stringify(report, null, 2));
console.log(`\n${results.length - failed}/${results.length} controlli ok`);
console.log(`screenshot in ${OUT}`);
console.log(`404 attesi: ${[...new Set(badResponses.map((entry) => entry.url))].join(', ') || 'nessuno'}`);

await browser.send('Target.closeTarget', { targetId: main.targetId }).catch(() => undefined);
main.close();
browser.close();
process.exit(failed === 0 ? 0 : 1);
