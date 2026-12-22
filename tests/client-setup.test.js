import test from 'node:test';
import assert from 'node:assert/strict';
import { applySetup, setupPages } from '../src/clientSetup.js';
import { applyClientModuleCommands } from '../src/shared/product/clientModules.js';
import { CLIENT_ALWAYS, CLIENT_OPTIONAL } from '../src/shared/product/roles.js';

test('only visible client pages can be selected as the starting page', () => {
  const rooms = [...CLIENT_ALWAYS, 'denik', 'nastaveni', 'kos', 'memento', 'mandala'];
  const changes = { denik: false, zapisnik: true };
  const result = setupPages(rooms, changes, 'zapisnik');
  assert.deepEqual(new Set(result.visible), new Set([...CLIENT_ALWAYS, 'zapisnik']));
  assert.equal(result.home, 'zapisnik');
  for (const preferred of ['denik', 'kos', 'klienti', 'nastaveni', '']) {
    const next = setupPages(rooms, changes, preferred);
    assert.equal(next.home, next.visible[0]);
  }
  assert.deepEqual(setupPages(['praxe'], { praxe: false }, 'praxe'), { visible: [], home: '' });
});

test('a first visit creates a private setup and makes the chosen page reachable', () => {
  const first = Object.freeze({ modules: null, training: { delivered: { plans: [] } }, journal: [] });
  const next = applySetup(first, { changes: { denik: true }, home: 'denik' });
  assert.deepEqual(next.modules, ['denik']);
  assert.equal(next.ui.home, 'denik');
  assert.equal(next.ui.navigation.rooms.denik.sidebar, true);
  assert.notEqual(next.ui.navigation.rooms.denik.hidden, true);
  assert.deepEqual(next.share, { habits: false, goals: false, training: false, trainingHistory: false });
  assert.deepEqual(next.training, first.training);
  assert.deepEqual(next.journal, first.journal);
  assert.equal(first.modules, null);
});

test('replay hides a page without disabling its module and restores an existing hidden page', () => {
  const current = {
    modules: ['denik', 'zapisnik'], share: { training: true, trainingHistory: true, goals: false },
    uiCfg: { spell: false }, ui: { home: 'denik', haptics: false, navigation: {
      order: ['denik', 'praxe'], dockOrder: ['praxe', 'trenink'],
      rooms: {
        denik: { hidden: false, sidebar: true, dock: true },
        zapisnik: { hidden: true, sidebar: false, dock: false },
        trenink: { sidebar: false, dock: true },
      },
    } },
  };
  const before = structuredClone(current);
  const next = applySetup(current, { changes: { denik: false, zapisnik: true }, home: 'zapisnik' });
  assert.deepEqual(current, before);
  assert.deepEqual(next.modules, before.modules);
  assert.deepEqual(next.share, before.share);
  assert.equal(next.ui.home, 'zapisnik');
  assert.equal(next.ui.haptics, false);
  assert.deepEqual(next.uiCfg, before.uiCfg);
  const { rooms, order, dockOrder } = next.ui.navigation;
  assert.deepEqual(order, before.ui.navigation.order);
  assert.deepEqual(dockOrder, before.ui.navigation.dockOrder);
  assert.deepEqual(rooms.trenink, before.ui.navigation.rooms.trenink);
  assert.equal(rooms.denik.hidden, true);
  assert.equal(rooms.denik.dock, true);
  assert.deepEqual(rooms.zapisnik, { hidden: false, sidebar: true, dock: false });
});

test('applying a draft preserves a coach update received while setup was open', () => {
  const draft = { changes: { denik: true }, home: 'denik' };
  const latest = applyClientModuleCommands({ modules: [], share: { goals: true } }, [
    { module: 'prameny', enabled: true, revision: 'r1' },
  ]);
  const next = applySetup(latest, draft);
  assert.deepEqual(new Set(next.modules), new Set(['denik', 'prameny']));
  assert.deepEqual(next.moduleCommandRevisions, { prameny: 'r1' });
  assert.deepEqual(next.ui.navigation.rooms.prameny, { hidden: false, sidebar: true });
  assert.deepEqual(next.share, { goals: true });
});

test('infrastructure, hidden and coach-only keys never become setup pages or modules', () => {
  const invalid = ['kos', 'nastaveni', 'memento', 'mandala', 'klienti', 'asistent', 'constructor', '__proto__'];
  const changes = Object.fromEntries([...CLIENT_OPTIONAL, ...invalid].map(key => [key, true]));
  const pages = setupPages([...CLIENT_ALWAYS, ...invalid], changes, 'klienti');
  assert.deepEqual(new Set(pages.visible), new Set([...CLIENT_ALWAYS, ...CLIENT_OPTIONAL]));
  const next = applySetup({ modules: [] }, { changes, home: 'praxe' });
  assert.deepEqual(new Set(next.modules), new Set(CLIENT_OPTIONAL));
  for (const key of invalid) assert.equal(Object.hasOwn(next.ui.navigation.rooms, key), false, key);
});
