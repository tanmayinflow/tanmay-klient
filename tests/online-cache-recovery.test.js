import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const origin = 'https://client.test';
const reply = (text, type = 'application/javascript') => new Response(text, { headers: { 'Content-Type': type } });

function harness({ open, fetch, keys, remove }) {
  const events = {};
  let claims = 0;
  const self = {
    addEventListener(type, fn) { events[type] = fn; },
    clients: { claim() { claims++; } },
  };
  vm.runInNewContext(source, { self, location: { origin }, URL, Response, Request, fetch, caches: { open, keys, delete: remove } });
  return {
    get(path, navigate = false) {
      const request = new Request(origin + path);
      if (navigate) Object.defineProperty(request, 'mode', { value: 'navigate' });
      let response;
      events.fetch({ request, respondWith(promise) { response = promise; } });
      return response;
    },
    async activate() {
      let done;
      events.activate({ waitUntil(promise) { done = promise; } });
      await done;
      assert.equal(claims, 1);
    },
  };
}

test('a full cache cannot replace fresh HTML with the previous app shell', async () => {
  const app = harness({
    open: async () => ({ match: async () => reply('old', 'text/html'), put: async () => { throw Error('quota'); } }),
    fetch: async () => reply('fresh', 'text/html'),
  });
  assert.equal(await (await app.get('/', true)).text(), 'fresh');
});

test('a blocked cache cannot prevent online startup or activation', async () => {
  const blocked = async () => { throw Error('unavailable'); };
  for (const fail of ['open', 'match']) {
    const app = harness({
      open: fail === 'open' ? blocked : async () => ({ match: blocked, put: blocked }),
      keys: fail === 'open' ? blocked : async () => ['assets-old'],
      remove: blocked,
      fetch: async req => reply(req.url, req.mode === 'navigate' ? 'text/html' : 'application/javascript'),
    });
    for (const path of ['/', '/assets/index-ABcd1234.js', '/assets/style.css']) {
      assert.equal(await (await app.get(path, path === '/')).text(), origin + path);
    }
    await app.activate();
  }
});

test('a cached hashed bundle needs no repeat download, a changed hash does, and a bad cached shell is ignored', async () => {
  const saved = new Map(), downloads = [];
  const app = harness({
    open: async () => ({
      match: async req => saved.get(req.url)?.clone(),
      put: async (req, res) => { saved.set(req.url, res); },
    }),
    fetch: async req => { downloads.push(req.url); return reply('bundle'); },
  });
  const one = '/assets/katalog-data-ABCD_123.js', two = '/assets/katalog-data-Zyx98765.js';
  for (const path of [one, one, two]) assert.equal(await (await app.get(path)).text(), 'bundle');
  assert.deepEqual(downloads, [origin + one, origin + two]);
  saved.set(origin + one, reply('login', 'text/html'));
  assert.equal(await (await app.get(one)).text(), 'bundle');
  assert.equal(downloads.length, 3);
  assert.equal(app.get('/api/state'), undefined);
  assert.equal(app.get('/api/notes-ABCD_123.js'), undefined);
});

test('idle training fetch ignores login pages and invalid responses, then works offline', async () => {
  const path = '/assets/trenink-data-ABcd1234.js';
  let saved, response;
  const app = harness({
    open: async () => ({ match: async () => saved?.clone(), put: async (_, value) => { saved = value; } }),
    fetch: async () => {
      if (!response) throw Error('offline');
      return response;
    },
  });
  for (response of [reply('login', 'text/html'), reply('error', 'text/plain'),
    Object.defineProperty(reply('redirect'), 'redirected', { value: true }), new Response('denied', { status: 403 })]) {
    await app.get(path);
    assert.equal(saved, undefined);
  }
  response = reply('training', 'application/javascript; charset=utf-8');
  await app.get(path);
  assert.equal(await saved.clone().text(), 'training');
  response = null;
  assert.equal(await (await app.get(path)).text(), 'training');
});

test('a rejected asset write never rejects the live response or leaves an unhandled promise', async () => {
  const app = harness({
    open: async () => ({ match: async () => undefined, put: async () => { throw Error('quota'); } }),
    fetch: async () => reply('online'),
  });
  assert.equal(await (await app.get('/assets/app-abc12345.js')).text(), 'online');
  await new Promise(resolve => setImmediate(resolve));
});

test('ordinary media still refreshes in the background, and a login page cannot replace it', async () => {
  const saved = [], jobs = [];
  let fetches = 0;
  const events = {};
  const cache = { match: async () => reply('old', 'image/png'), put: async (_, response) => saved.push(await response.text()) };
  vm.runInNewContext(source, {
    self: { addEventListener(type, fn) { events[type] = fn; } }, location: { origin }, URL, Response, Request,
    caches: { open: async () => cache },
    fetch: async () => ++fetches === 1 ? reply('updated', 'image/png') : reply('login', 'text/html'),
  });
  for (let i = 0; i < 2; i++) {
    let response;
    events.fetch({ request: new Request(origin + '/images/art.png'), respondWith(p) { response = p; }, waitUntil(p) { jobs.push(p); } });
    assert.equal(await (await response).text(), 'old');
    await Promise.all(jobs);
  }
  assert.equal(fetches, 2);
  assert.deepEqual(saved, ['updated']);
});
