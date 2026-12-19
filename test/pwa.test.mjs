// Run with: node --test
// Checks the install and offline layer: manifest, icons, CSP and the service worker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, root), 'utf8');
const exists = (path) => fs.existsSync(new URL(path, root));
const html = read('index.html');
const swSource = read('sw.js');
const manifest = JSON.parse(read('manifest.webmanifest'));

function pngSize(path) {
  const b = fs.readFileSync(new URL(path, root));
  assert.deepEqual([...b.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], `${path} is a PNG`);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

// ---- manifest and icons ----
test('manifest has what browsers need to offer an install', () => {
  assert.equal(manifest.name, 'LocalCrypt');
  assert.ok(manifest.short_name && manifest.short_name.length <= 12);
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './', 'relative, so it works under a repository sub-path');
  assert.equal(manifest.scope, './');
  assert.match(manifest.background_color, /^#[0-9a-f]{6}$/i);
  assert.match(manifest.theme_color, /^#[0-9a-f]{6}$/i);
});

test('every manifest icon exists and really has the size it declares', () => {
  for (const icon of manifest.icons) {
    assert.ok(exists(icon.src), `${icon.src} is missing`);
    const [w, h] = pngSize(icon.src);
    assert.equal(`${w}x${h}`, icon.sizes, icon.src);
    assert.equal(icon.type, 'image/png');
  }
});

test('manifest offers 192 and 512 icons, and a maskable one', () => {
  const has = (size, purpose) => manifest.icons.some((i) => i.sizes === size && i.purpose === purpose);
  assert.ok(has('192x192', 'any'));
  assert.ok(has('512x512', 'any'));
  assert.ok(has('512x512', 'maskable'));
});

test('the page links the manifest and an Apple touch icon, and the colours agree', () => {
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/);
  const touch = html.match(/<link rel="apple-touch-icon" href="([^"]+)">/);
  assert.ok(touch && exists(touch[1]), 'apple-touch-icon file exists');
  assert.deepEqual(pngSize(touch[1]), [180, 180]);
  assert.match(html, new RegExp(`<meta name="theme-color" content="${manifest.theme_color}">`, 'i'));
});

// ---- CSP stays closed ----
test('CSP allows the manifest, the worker and own icons, and never a remote origin', () => {
  const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  const directives = Object.fromEntries(csp.split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
    const [name, ...sources] = d.split(/\s+/);
    return [name, sources];
  }));
  assert.deepEqual(directives['default-src'], ["'none'"]);
  assert.deepEqual(directives['manifest-src'], ["'self'"]);
  assert.deepEqual(directives['worker-src'], ["'self'"]);
  assert.deepEqual(directives['img-src'], ["'self'", 'data:']);
  assert.equal(directives['connect-src'], undefined, 'the page must not be allowed to connect anywhere');
  const allowed = new Set(["'none'", "'self'", "'unsafe-inline'", 'data:']);
  for (const [name, sources] of Object.entries(directives)) {
    for (const source of sources) assert.ok(allowed.has(source), `${name} allows ${source}`);
  }
});

test('the service worker is registered only over http(s), never from file://', () => {
  assert.match(html, /'serviceWorker' in navigator && \/\^https\?:\$\/\.test\(location\.protocol\)/);
  assert.match(html, /navigator\.serviceWorker\.register\('sw\.js'\)/);
});

// ---- service worker behaviour, with a fake cache and network ----
const BASE = 'https://example.test/app/';

function loadWorker({ network }) {
  const handlers = {};
  const stores = new Map();                              // cache name -> Map(url -> Response)
  const key = (input) => (typeof input === 'string' ? new URL(input, BASE).href : input.url);
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        async addAll(urls) {
          for (const url of urls) {
            const res = await network(new URL(url, BASE).href);
            if (!res.ok) throw new Error(`addAll: ${url} answered ${res.status}`);
            store.set(key(url), res);
          }
        },
        async put(request, response) { store.set(key(request), response); },
      };
    },
    async keys() { return [...stores.keys()]; },
    async delete(name) { return stores.delete(name); },
    async match(request) {
      for (const store of stores.values()) if (store.has(key(request))) return store.get(key(request)).clone();
      return undefined;
    },
  };
  const calls = [];
  const fetchImpl = async (request, options) => { calls.push({ url: key(request), options }); return network(key(request)); };
  const self = { location: new URL(BASE + 'sw.js'), addEventListener: (type, fn) => { handlers[type] = fn; }, clients: { claim: async () => { self.claimed = true; } } };
  new Function('self', 'caches', 'fetch', 'Response', 'URL', swSource)(self, caches, fetchImpl, Response, URL);
  return { handlers, stores, caches, self, calls };
}
async function fire(worker, type, extra = {}) {
  const event = { waitUntil(p) { this.work = p; }, respondWith(p) { this.answer = p; this.responded = true; }, ...extra };
  worker.handlers[type](event);
  if (event.work) await event.work;
  return event;
}
const ok = (body = 'ok') => new Response(body, { status: 200 });
const pageRequest = (path, extra = {}) => ({ url: new URL(path, BASE).href, method: 'GET', mode: 'no-cors', ...extra });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test('worker: install stores every listed file, and the list matches the files on disk', async () => {
  const w = loadWorker({ network: async () => ok() });
  await fire(w, 'install');
  const stored = [...w.stores.get('localcrypt-v1').keys()].map((u) => u.replace(BASE, ''));
  const FILES_BLOCK = swSource.match(/const FILES = \[([\s\S]*?)\];/)[1];
  const listed = [...FILES_BLOCK.matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]);
  assert.ok(listed.length >= 6);
  for (const file of listed) {
    if (file) assert.ok(exists(file), `${file} is precached but missing`);
  }
  assert.deepEqual(stored.sort(), listed.map((f) => f).sort());
  for (const icon of manifest.icons) assert.ok(listed.includes(icon.src), `${icon.src} must be precached`);
  assert.ok(listed.includes('index.html') && listed.includes('manifest.webmanifest'));
});

test('worker: install fails as a whole if a file cannot be fetched, so nothing half-installed', async () => {
  const w = loadWorker({ network: async (url) => (url.endsWith('manifest.webmanifest') ? new Response('', { status: 404 }) : ok()) });
  await assert.rejects(fire(w, 'install'), /manifest\.webmanifest/);
});

test('worker: activate removes old caches, keeps the current one and takes control', async () => {
  const w = loadWorker({ network: async () => ok() });
  await w.caches.open('localcrypt-v0'); await w.caches.open('other-app'); await w.caches.open('localcrypt-v1');
  await fire(w, 'activate');
  assert.deepEqual([...w.stores.keys()], ['localcrypt-v1']);
  assert.equal(w.self.claimed, true);
});

test('worker: ignores non-GET requests and other origins, so no user data can pass through', async () => {
  const w = loadWorker({ network: async () => ok() });
  for (const request of [pageRequest('index.html', { method: 'POST' }), pageRequest('index.html', { method: 'PUT' }), pageRequest('index.html', { method: 'DELETE' }), { url: 'https://evil.test/x.js', method: 'GET', mode: 'no-cors' }, { url: 'http://example.test/app/index.html', method: 'GET' }]) {
    const e = await fire(w, 'fetch', { request });
    assert.equal(e.responded, undefined, `${request.method} ${request.url} must be left alone`);
  }
  assert.equal(w.calls.length, 0, 'the worker made no request of its own');
});

test('worker: online, the network wins, revalidates, and the copy is stored', async () => {
  const w = loadWorker({ network: async () => ok('fresh') });
  await w.caches.open('localcrypt-v1').then((c) => c.put(pageRequest('index.html'), ok('stale')));
  const e = await fire(w, 'fetch', { request: pageRequest('index.html') });
  assert.equal(await (await e.answer).text(), 'fresh');
  assert.equal(w.calls[0].options.cache, 'no-cache');
  await settle();
  assert.equal(await (await w.caches.match(pageRequest('index.html'))).text(), 'fresh');
});

test('worker: offline, it answers from the cache', async () => {
  const w = loadWorker({ network: async () => ok('v1') });
  await fire(w, 'install');
  const down = loadWorker({ network: async () => { throw new TypeError('offline'); } });
  down.stores.set('localcrypt-v1', w.stores.get('localcrypt-v1'));
  const e = await fire(down, 'fetch', { request: pageRequest('index.html') });
  assert.equal(await (await e.answer).text(), 'v1');
});

test('worker: offline navigation to an unknown address falls back to the app page', async () => {
  const w = loadWorker({ network: async () => ok('app page') });
  await fire(w, 'install');
  const down = loadWorker({ network: async () => { throw new TypeError('offline'); } });
  down.stores.set('localcrypt-v1', w.stores.get('localcrypt-v1'));
  const nav = await fire(down, 'fetch', { request: pageRequest('?utm=x', { mode: 'navigate' }) });
  assert.equal(await (await nav.answer).text(), 'app page');
  const asset = await fire(down, 'fetch', { request: pageRequest('nope.js') });
  assert.equal((await asset.answer).type, 'error', 'a missing asset is an error, not the app page');
});

test('worker: error responses are passed on but never cached', async () => {
  const w = loadWorker({ network: async () => new Response('missing', { status: 404 }) });
  const e = await fire(w, 'fetch', { request: pageRequest('gone.js') });
  assert.equal((await e.answer).status, 404);
  await settle();
  assert.equal(await w.caches.match(pageRequest('gone.js')), undefined);
});

test('worker: source has no storage of user data and no network calls beyond its own fetch', () => {
  assert.doesNotMatch(swSource, /\b(localStorage|indexedDB|postMessage|XMLHttpRequest|WebSocket|sendBeacon|importScripts)\b/);
  assert.equal((swSource.match(/\bfetch\(/g) || []).length, 1);
  assert.doesNotMatch(swSource, /https?:\/\//);
});
