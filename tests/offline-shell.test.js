import test from 'node:test';
import assert from 'node:assert/strict';
import { markWorkspace, prepareWorkspace } from '../src/shared/product/offlineShell.js';

const version = 'tanmay-v3';
const entry = 'assets/index-aabbccdd.js';
const runtime = 'assets/runtime-eee11111.js';
const app = 'assets/App-22222222.js';
const catalogue = 'assets/katalog-data-33333333.js';
const training = 'assets/trenink-data-33333333.js';
const style = 'assets/index-44444444.css';
const bundle = {
  [entry]: { imports: [runtime], dynamicImports: [app, training] },
  [runtime]: { imports: [] },
  [app]: { imports: [runtime, catalogue] },
  [catalogue]: { imports: [] },
  [training]: { imports: [] },
  [style]: {},
};
const html = markWorkspace('<html><head><script src="/' + entry + '"></script></head><body></body></html>',
  bundle, 'const VERSION = "' + version + '";');
const manifest = html.match(/name="tanmay-workspace-offline" content="([^"]+)"/)[1];
const response = (text, type = 'text/html') => new Response(text, { headers: { 'Content-Type': type } });

function harness() {
  const calls = [];
  let active = true;
  const stores = new Map();
  const storage = {
    async open(name) {
      if (!stores.has(name)) {
        const saved = new Map();
        stores.set(name, {
          match: async path => saved.get(path)?.clone(),
          put: async (path, value) => saved.set(path, value),
        });
      }
      return stores.get(name);
    },
  };
  const handlers = new Map();
  async function request(path, options) {
    calls.push(path);
    assert.equal(options.mode, 'same-origin');
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.cache, 'reload');
    if (handlers.has(path)) return handlers.get(path)();
    return path === '/' ? response(html) : response('fixture', path.endsWith('.css') ? 'text/css' : 'text/javascript');
  }
  return {
    calls, handlers, stop: () => { active = false; },
    shell: async () => (await storage.open('shell-' + version)).match('/index.html'),
    save: async (path, value) => (await storage.open((path === '/index.html' ? 'shell-' : 'assets-') + version)).put(path, value),
    warm: (value = manifest, saveData = false) => prepareWorkspace(value, { storage, request, current: () => active, saveData }),
  };
}

test('the first workspace snapshots only the entry, its static dependencies and the gated App', async () => {
  const h = harness();
  assert.ok(!html.includes(training));
  assert.equal(await h.warm(), true);
  assert.equal(h.calls.at(-1), '/');
  assert.deepEqual(h.calls.slice(0, -1), [app, entry, runtime, style, catalogue].sort().map(p => '/' + p));
  assert.equal(await (await h.shell()).text(), html);
  h.calls.length = 0;
  assert.equal(await h.warm(), true);
  assert.deepEqual(h.calls, []);
});

test('a failed release leaves the last working shell intact and can finish later', async () => {
  const h = harness();
  await h.save('/index.html', response('previous'));
  const failure = '/' + runtime;
  h.handlers.set(failure, () => { throw TypeError('offline'); });
  await assert.rejects(h.warm(), /offline/);
  assert.equal(await (await h.shell()).text(), 'previous');
  h.handlers.clear();
  h.calls.length = 0;
  assert.equal(await h.warm(), true);
  assert.deepEqual(h.calls, [failure, '/']);
  assert.equal(await (await h.shell()).text(), html);
});

test('wrong-release HTML, login, partial, denied, blank and invalid files cannot be promoted', async () => {
  for (const [path, result] of [
    ['/', response('login')], ['/', response(html.replaceAll(entry, 'assets/index-aaaaaaaa.js'))],
    ['/', response(html.slice(0, -10))], ['/', Object.defineProperty(response(html), 'redirected', { value: true })],
    ['/' + app, response('login')], ['/' + app, response('', 'application/javascript')],
    ['/' + app, new Response('partial', { status: 206, headers: { 'Content-Type': 'text/javascript' } })],
    ['/' + style, response('gateway', 'text/plain')], ['/' + app, new Response('locked', { status: 403 })],
  ]) {
    const h = harness();
    h.handlers.set(path, () => result);
    assert.equal(await h.warm(), false, path);
    assert.equal(await h.shell(), undefined);
  }
});

test('no startup bundle download on a metered connection, stale session or unexpected path', async () => {
  const h = harness();
  assert.equal(await h.warm(manifest, true), false);
  for (const suffix of [' /api/state', ' https://example.test/x', ' /assets/../index-aabbbccc.js', ' /assets/index-aabbbccc.js?q=1']) {
    assert.equal(await h.warm(manifest + suffix), false);
  }
  h.stop();
  assert.equal(await h.warm(), false);
  assert.equal(await h.shell(), undefined);
  assert.deepEqual(h.calls, []);
});

test('an account change while the shell is downloading aborts final publication', async () => {
  const h = harness();
  h.handlers.set('/', () => { h.stop(); return response(html); });
  assert.equal(await h.warm(), false);
  assert.equal(await h.shell(), undefined);
});
