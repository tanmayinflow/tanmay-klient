import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const mirror = new URL('../src/shared/ui/lookStorage.js', import.meta.url);
const source = existsSync(mirror) ? mirror : new URL('../ui/lookStorage.js', import.meta.url);
const { CUSTOM_LOOK_IDS, SAVED_LOOKS_KEY, MAX_SAVED_LOOKS, MAX_LOOK_NAME_LENGTH,
  normalizeLook, lookKey, readLooks, writeLooks, saveLook } = await import(source);
const { APPEARANCE_PRESET_IDS, DEFAULT_PRESET } = await import(new URL('themeRegistry.js', source));

function memory(initial = null) {
  const data = new Map([[SAVED_LOOKS_KEY, initial], ['tm-appearance-v3', 'active'], ['coll', 'content']]);
  const writes = [];
  return { data, writes, getItem: key => data.get(key) ?? null,
    setItem(key, value) { writes.push(key); data.set(key, value); } };
}
const sample = { id: 'my-look', name: 'Moje ráno', ...normalizeLook('landscape-day') };

test('all six new looks have their own defaults and existing presets keep the classic header', () => {
  assert.deepEqual(CUSTOM_LOOK_IDS, ['notebook', 'porcelain', 'amber', 'terracotta', 'blackberry', 'deep-forest']);
  const recipes = [
    ['terrain', 'none', 'paper', 'contrast'], ['wave', 'none', 'soft', 'paper'],
    ['ridge', 'none', 'soft', 'paper'], ['terrain', 'tone', 'bold', 'contrast'],
    ['terrain', 'tone', 'soft', 'paper'], ['terrain', 'glass', 'bold', 'contrast'],
  ];
  CUSTOM_LOOK_IDS.forEach((preset, i) => {
    const [line, fill, head, dock] = recipes[i];
    assert.deepEqual(normalizeLook(preset), { preset, line, fill, head, dock });
  });
  for (const preset of APPEARANCE_PRESET_IDS.filter(id => !CUSTOM_LOOK_IDS.includes(id))) {
    assert.deepEqual(normalizeLook({preset}), {preset, line:'terrain', fill:'glass', head:'bold', dock:'contrast'});
  }
});

test('keys depend only on visible choices, and normalization is stable for every combination', () => {
  const keys = new Set();
  for (const preset of APPEARANCE_PRESET_IDS) for (const head of ['paper', 'soft', 'bold'])
    for (const dock of ['paper', 'contrast']) for (const line of ['terrain', 'double', 'single', 'wave', 'ridge', 'deckle', 'none'])
      for (const fill of ['none', 'tone', 'glass']) {
        const raw = { ...sample, preset, line, head, dock, fill };
        const look = normalizeLook(raw);
        assert.deepEqual(look, { preset, head, dock, line, fill: line === 'terrain' ? fill : 'none' });
        assert.deepEqual(normalizeLook(look), look);
        assert.equal(lookKey(raw), lookKey(look));
        keys.add(lookKey(raw));
      }
  assert.equal(keys.size, APPEARANCE_PRESET_IDS.length * 3 * 2 * 9);
});

test('malformed choices do not introduce new styles or bring back removed presets', () => {
  for (const preset of [null, '__proto__', 'constructor', 'mineral-pigments', ['sage'], { toString: null }]) {
    assert.deepEqual(normalizeLook({ preset, fill: [], line: 'invalid', dock: {}, head: 'inherit' }), normalizeLook(DEFAULT_PRESET));
  }
});

test('saving, switching, renaming and deleting work without altering the active theme or personal data', () => {
  const store = memory();
  const first = saveLook([], '  Mech    na skále ', { ...sample, head: 'paper', note: 'not a theme property' });
  assert.equal(first.item.name, 'Mech na skále');
  assert.notEqual(first.item.id, sample.id);
  assert.ok(!('note' in first.item));
  const second = saveLook(first.items, 'Večer', 'landscape-night');
  assert.deepEqual(second.items, [second.item, first.item]);
  assert.deepEqual(first.items, [first.item]);
  const updated = saveLook(second.items, 'Ráno', { ...first.item, line: 'single' }, first.item.id);
  assert.equal(updated.item.id, first.item.id);
  assert.equal(updated.item.fill, 'none');
  assert.deepEqual(updated.items, [second.item, updated.item]);
  assert.equal(writeLooks(updated.items, store), true);
  assert.deepEqual(readLooks(store), updated.items);
  assert.equal(writeLooks([second.item], store), true);
  assert.deepEqual(readLooks(store), [second.item]);
  assert.equal(writeLooks([], store), true);
  assert.deepEqual(readLooks(store), []);
  assert.ok(store.writes.every(key => key === SAVED_LOOKS_KEY));
  assert.equal(store.getItem('tm-appearance-v3'), 'active');
  assert.equal(store.getItem('coll'), 'content');
});

test('names handle Czech diacritics, whitespace, malicious input and accidental duplicates', () => {
  for (const name of ['', ' \t ', '\u200B', '\u202eabc', '\uD800', null, [], 'x'.repeat(MAX_LOOK_NAME_LENGTH + 1)]) {
    assert.deepEqual(saveLook([], name, sample), {error:'name'});
  }
  assert.deepEqual(saveLook([sample], 'moje   RA\u0301NO', sample), {error:'duplicate'});
  assert.deepEqual(saveLook([sample], 'Moje', sample, 'deleted'), {error:'missing'});
  assert.equal(saveLook([sample], 'MOJE RÁNO', sample, sample.id).item.id, sample.id);
  assert.equal(saveLook([], 'x'.repeat(MAX_LOOK_NAME_LENGTH), sample).items.length, 1);
});

test('a full gallery still permits edits without evicting any saved look', () => {
  const list = Array.from({length:MAX_SAVED_LOOKS}, (_, i) => ({...sample, name:'A'+i, id:'a'+i}));
  assert.deepEqual(saveLook(list, 'Extra', sample), {error:'limit'});
  assert.equal(saveLook(list, 'Extra', sample, 'a1').items.length, list.length);
  const store = memory();
  assert.equal(writeLooks(list, store), true);
  assert.equal(writeLooks([...list, sample], store), false);
  assert.deepEqual(readLooks(store), list);
});

test('reading damaged storage recovers valid entries without rewriting or accepting unknown presets', () => {
  const other = { ...sample, id:'another', name:'Hvozd' };
  const broken = [null, { ...sample, id:'not an id' }, {...sample,id:'other'}, {...other,id:'MY-LOOK'},
    {...other,preset:'removed'}, {...other,head:'url(unknown)'}, {...other,fill:undefined}];
  const store = memory(JSON.stringify([sample, ...broken, other]));
  assert.deepEqual(readLooks(store), [sample, other]);
  assert.equal(writeLooks([sample, ...broken], store), false);
  assert.equal(store.writes.length, 0);
  for (const raw of [null, '{', '[]', '{}', 'true', '["invalid"]']) assert.deepEqual(readLooks(memory(raw)), []);
});

test('inaccessible or unreliable storage cannot report a successful save', () => {
  const blocked = () => { throw new Error('unavailable'); };
  assert.deepEqual(readLooks({getItem:blocked}), []);
  const unreadable = memory(JSON.stringify([sample]));
  unreadable.getItem = blocked;
  assert.equal(writeLooks([], unreadable), false);
  assert.equal(unreadable.writes.length, 0);
  assert.equal(writeLooks([sample], {getItem:() => null, setItem:blocked}), false);
  const store = memory(JSON.stringify([sample]));
  store.setItem = () => {};
  assert.equal(writeLooks([], store), false);
  assert.deepEqual(readLooks(store), [sample]);
  assert.equal(writeLooks([sample], {setItem() {}, getItem:() => '[{'}), false);
});
