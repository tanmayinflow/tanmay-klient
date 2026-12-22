// Reviewed static exercise masks. Run before development, tests and production builds.
// Only the individual WebPs go to dist. No archive is requested in the browser.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { TRAINER_DAVID } from '../src/library/davidRelease.js';
import { TRAINER_DAVID as fullRegistry } from '../src/library/davidContacts.js';
import { DAVID_ART } from '../src/shared/ui/davidArt.js';

const root = resolve(import.meta.dirname, '..');
const source = join(root, 'artwork/david/v3');
const dest = join(root, 'public/media/david/v3');
const hash = data => createHash('sha256').update(data).digest('hex');
const index = JSON.parse(readFileSync(join(source, 'index.json'), 'utf8'));
const ids = Object.keys(TRAINER_DAVID);
const files = new Set();

function writeMask(directory, file, size, bytes) {
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', file);
  assert.equal(bytes.readUInt32LE(4) + 8, bytes.length, file);
  assert.equal(bytes.toString('ascii', 8, 16), 'WEBPVP8L', file);
  assert.equal(bytes[20], 47, file);
  const header = bytes.readUInt32LE(21);
  assert((header & 16383) + 1 === size && ((header >>> 14) & 16383) + 1 === size
    && ((header >>> 28) & 1) === 1, file);
  const target = join(directory, file);
  if (!existsSync(target) || !bytes.equals(readFileSync(target))) writeFileSync(target, bytes);
}

assert.equal(index.version, 3);
assert.equal(index.count, ids.length);
assert.equal(index.registry, hash(JSON.stringify(TRAINER_DAVID)));
mkdirSync(dest, {recursive:true});

for (const [part, fingerprint] of index.parts.entries()) {
  const name = String(part + 1).padStart(3, '0') + '.json.gz';
  const data = readFileSync(join(source, name));
  assert.equal(hash(data), fingerprint, name);
  const items = JSON.parse(gunzipSync(data, { maxOutputLength: 4 * 1024 * 1024 }).toString());
  for (const { id, replaces, layers } of items) {
    assert.match(id, /^[a-z0-9][a-z0-9_-]*$/);
    assert.ok(Object.hasOwn(TRAINER_DAVID, id), id);
    const stem = TRAINER_DAVID[id].base.split('/').at(-1);
    assert(stem === id || stem === 'pose-' + hash(id).slice(0, 16), id);
    assert.equal(TRAINER_DAVID[id].base, '/media/david/v3/' + stem);
    assert.equal(replaces, TRAINER_DAVID[id].replaces, id);
    assert.match(replaces, /^[a-f0-9]{64}$/);
    for (const size of [256, 960]) for (const plane of ['ink', 'shorts']) {
      const key = plane + '-' + size;
      const file = stem + '-' + key + '.webp';
      assert(!files.has(file), 'Duplicate mask ' + file);
      files.add(file);
      writeMask(dest, file, size, Buffer.from(layers[key], 'base64'));
    }
  }
}

assert.equal(files.size, ids.length * 4);
for (const file of readdirSync(dest)) assert(files.has(file), 'Unexpected v3 mask ' + file);

// The final seven plates are small enough to track directly. Check them against
// the reviewed export together with the ID and the original source binding.
const contacts = join(root, 'public/media/david/v4');
const names = new Set();
const approved = [];
for (const [id, entry] of Object.entries(fullRegistry)) {
  if (Object.hasOwn(TRAINER_DAVID, id)) {
    assert.deepEqual(entry, TRAINER_DAVID[id], id);
    continue;
  }
  assert.match(id, /^[a-z0-9][a-z0-9_-]*$/);
  const stem = entry.base.split('/').at(-1);
  assert(stem === id || stem === 'pose-' + hash(id).slice(0, 16), id);
  assert.equal(entry.base, '/media/david/v4/' + stem);
  const pairs = [];
  for (const size of [256, 960]) for (const plane of ['ink', 'shorts']) {
    const file = stem + '-' + plane + '-' + size + '.webp';
    names.add(file);
    pairs.push([file, hash(readFileSync(join(contacts, file)))]);
  }
  approved.push([id, entry.replaces, pairs]);
}
assert.equal(approved.length, 7);
assert.equal(names.size, 28);
assert.equal(hash(JSON.stringify(approved)), '19c3a8c75bcd4ec631c1e43896f3b98780e822dae76fcab868af0e3d64fe0986');
assert.deepEqual(new Set(readdirSync(contacts)), names);
assert.equal(Object.keys(fullRegistry).length, ids.length + approved.length);
console.log('David · ' + Object.keys(fullRegistry).length + ' plates · ' + (files.size + names.size) + ' verified WebP masks');

// Each skin follows one specific pair of original layers, including the
// four older poses in the appearance editor. Never reuse a mask after a redraw.
const skinSource = join(root, 'artwork/david/skin-v1');
// The archive schema stays at v1. The public revision invalidates cached silhouettes.
const skinDest = join(root, 'public/media/david/skin-v2');
const skins = JSON.parse(readFileSync(join(skinSource, 'index.json'), 'utf8'));
const pending = new Map();
for (const { base } of [...Object.values(fullRegistry), ...Object.values(DAVID_ART)]) {
  assert.match(base, /^\/media\/david\/v[134]\/[a-z0-9_-]+$/);
  pending.set(base.split('/').slice(-2).join('-'), base);
}
assert.equal(skins.version, 1);
assert.equal(skins.count, pending.size);
mkdirSync(skinDest, { recursive: true });
const skinFiles = new Set();
for (const [part, fingerprint] of skins.parts.entries()) {
  const name = String(part + 1).padStart(3, '0') + '.json.gz';
  const bytes = readFileSync(join(skinSource, name));
  assert.equal(hash(bytes), fingerprint, name);
  const records = JSON.parse(gunzipSync(bytes, { maxOutputLength: 4 * 1024 * 1024 }).toString());
  for (const { stem, fingerprint: original, layers } of records) {
    const base = pending.get(stem);
    assert.ok(base, 'Unknown or duplicate skin ' + stem);
    pending.delete(stem);
    const pair = ['ink', 'shorts'].map(layer => readFileSync(join(root, 'public', base + '-' + layer + '-960.webp')));
    assert.equal(hash(Buffer.concat(pair)), original, 'Changed drawing ' + stem);
    assert.equal(layers.length, 2);
    for (const [slot, size] of [256, 960].entries()) {
      const file = stem + '-skin-' + size + '.webp';
      writeMask(skinDest, file, size, Buffer.from(layers[slot], 'base64'));
      skinFiles.add(file);
    }
  }
}
assert.equal(pending.size, 0, 'Missing David fills');
assert.deepEqual(new Set(readdirSync(skinDest)), skinFiles);
console.log('David · ' + skinFiles.size + ' verified skin masks');
