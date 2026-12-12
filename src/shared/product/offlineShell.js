import { readDeviceAccess } from './devicePrivacy.js';

const marker = 'tanmay-workspace-offline';
const assetPath = /^\/assets\/[\w.-]+-[\w-]{8,}\.(?:m?js|css)$/;
const entryPath = /^\/assets\/index-[\w-]{8,}\.js$/;
const versionPattern = /^tanmay-v\d+$/;
const tag = value => '<meta name="' + marker + '" content="' + value + '">';

// Build time. Record static dependencies of the entry and the gated owner's
// App, without causing a preload. Training and other optional imports stay lazy.
export function markWorkspace(html, bundle, worker) {
  const version = worker.match(/const VERSION = "(tanmay-v\d+)"/)?.[1];
  const files = new Set();
  function include(name) {
    if (files.has(name)) return;
    if (!assetPath.test('/' + name) || !bundle[name]) throw Error('Invalid workspace asset: ' + name);
    files.add(name);
    for (const dep of bundle[name].imports || []) include(dep);
  }
  for (const name of Object.keys(bundle)) {
    if (/^assets\/(?:index|App)-[\w-]{8,}\.(js|css)$/.test(name)) include(name);
  }
  const paths = [...files].sort().map(name => '/' + name);
  if (!version || !paths.some(path => entryPath.test(path)) || paths.some(p => p.startsWith('/assets/trenink-data-'))) {
    throw Error('Missing or inconsistent workspace entry');
  }
  return html.replace('</head>', tag([version, ...paths].join(' ')) + '\n  </head>');
}

function valid(response, path) {
  if (!response || response.status !== 200 || response.redirected || !response.body ||
      response.headers.has('content-range') || response.headers.get('content-length') === '0') return false;
  const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (path === '/') return type === 'text/html';
  return path.endsWith('.css') ? type === 'text/css' : /^(application|text)\/(java|ecma)script$/.test(type);
}

async function sameShell(response, manifest, entry) {
  if (!valid(response, '/')) return false;
  const text = await response.text();
  return text.includes(tag(manifest)) && text.includes('src="' + entry + '"') && /<\/html>\s*$/i.test(text);
}

const options = { mode: 'same-origin', credentials: 'same-origin', redirect: 'manual', cache: 'reload', priority: 'low' };

// The first visit is uncontrolled until the worker has installed and claimed
// the tab. Never publish an offline shell before all its required files exist.
export async function prepareWorkspace(manifest, { storage, request, current, saveData }) {
  const [version, ...paths] = manifest.split(' ');
  const entry = paths.find(p => entryPath.test(p));
  if (!entry || !versionPattern.test(version) || paths.length > 64 || !paths.every(p => assetPath.test(p))) return false;
  const assets = await storage.open('assets-' + version);
  const shell = await storage.open('shell-' + version);
  for (const path of paths) {
    if (!current()) return false;
    const cached = await assets.match(path);
    if (valid(cached, path)) continue;
    if (saveData) return false;
    const response = await request(path, options);
    if (!valid(response, path) || !(await response.clone().arrayBuffer()).byteLength || !current()) return false;
    await assets.put(path, response);
  }
  if (!current()) return false;
  if (await sameShell(await shell.match('/index.html'), manifest, entry)) return true;
  // Fetch only a clean root document. Never serialize the running DOM or
  // save a navigation query, a login redirect, or a different release.
  const response = await request('/', options);
  if (!current() || !valid(response, '/') || !await sameShell(response.clone(), manifest, entry) || !current()) return false;
  await shell.put('/index.html', response);
  return true;
}

export function installWorkspaceWarmup() {
  const manifest = document.querySelector('meta[name="' + marker + '"]')?.getAttribute('content');
  if (!manifest || !('serviceWorker' in navigator) || !('caches' in window)) return;
  let generation = 0;
  window.addEventListener('tm-workspace-ready', () => {
    const access = readDeviceAccess();
    if (!access.owner || !access.revision || access.locked || access.logoutPending) return;
    const token = ++generation;
    const current = () => {
      const now = readDeviceAccess();
      return generation === token && now.owner === access.owner && now.revision === access.revision && !now.locked && !now.logoutPending;
    };
    let attempt = 0;
    async function run() {
      if (!current()) return;
      if (!navigator.serviceWorker.controller) {
        navigator.serviceWorker.addEventListener('controllerchange', run, { once: true });
        return;
      }
      if (!navigator.onLine) { window.addEventListener('online', run, { once: true }); return; }
      if (document.hidden) { document.addEventListener('visibilitychange', run, { once: true }); return; }
      const saveData = !!navigator.connection?.saveData;
      try {
        if (await prepareWorkspace(manifest, { storage: caches, request: fetch, current, saveData })) return;
      } catch { /* Optional, including blocked storage or quota exhaustion. */ }
      if (current() && !saveData && attempt++ === 0) window.setTimeout(run, 12000);
    }
    void navigator.serviceWorker.ready.then(() => {
      if (window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 5000 });
      else window.setTimeout(run, 1000);
    }).catch(() => {});
  });
}
