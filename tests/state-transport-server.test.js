import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { makeD1 } from './helpers/env.js';
import { STATE_LIMIT, encodeState, readStateDocument, writeStateDocument } from '../src/shared/product/stateStorage.js';
import { ensureStateTransport, handleStateTransport, STATE_TRANSPORT_PART_BYTES, STATE_TRANSPORT_READ_CHARS } from '../src/shared/product/stateTransportServer.js';
import { stateTransportFetch } from '../src/shared/product/stateTransportClient.js';

const hash = text => createHash('sha256').update(text).digest('hex');
const size = text => Buffer.byteLength(text);
async function setup() {
  const db = makeD1();
  await db.prepare('CREATE TABLE state (user_id TEXT PRIMARY KEY,doc TEXT NOT NULL,version INTEGER NOT NULL,updated_at INTEGER NOT NULL)').run();
  await ensureStateTransport(db);
  return db;
}
async function call(db, action, body, userId = 'a', options = {}) {
  const request = new Request(`https://test.invalid/api/state?transport=chunks&action=${action}`, body === undefined ? {} : { method: 'PUT', body: JSON.stringify(body) });
  const response = await handleStateTransport(request, { db, userId, ...options });
  return { status: response.status, ...await response.json() };
}
function split(text) {
  const bytes = Buffer.from(text), parts = [];
  for (let start = 0; start < bytes.length;) {
    let end = Math.min(start + STATE_TRANSPORT_PART_BYTES, bytes.length);
    while (end < bytes.length && (bytes[end] & 0xc0) === 0x80) end--;
    parts.push(bytes.subarray(start, end).toString('utf8')); start = end;
  }
  return parts;
}
async function begin(db, doc, { userId = 'a', baseVersion, extra = {}, options = {} } = {}) {
  const text = JSON.stringify(doc), parts = split(text);
  const started = await call(db, 'start', { baseVersion, rev: doc.rev || 0, bytes: size(text), sha256: hash(text), parts: parts.length, ...extra }, userId, options);
  assert.equal(started.status, 200, JSON.stringify(started));
  return { uploadId: started.uploadId, parts, text, userId, options };
}
async function fill(db, upload) {
  for (const [part, data] of upload.parts.entries()) {
    const saved = await call(db, 'part', { uploadId: upload.uploadId, part, data, sha256: hash(data) }, upload.userId, upload.options);
    assert.equal(saved.status, 200, JSON.stringify(saved));
    assert.equal(saved.bytes, size(data)); assert.equal(saved.part, part);
  }
}
async function receive(db, userId = 'a') {
  const manifest = await call(db, 'manifest', undefined, userId);
  assert.equal(manifest.status, 200);
  if (manifest.empty) return null;
  const output = [];
  for (const descriptor of manifest.chunks) {
    const part = await call(db, `read&version=${manifest.version}&part=${descriptor.part}&offset=${descriptor.offset}`, undefined, userId);
    assert.equal(part.status, 200, JSON.stringify(part));
    assert.equal([...part.data].length, descriptor.length);
    assert.ok(descriptor.length <= STATE_TRANSPORT_READ_CHARS);
    assert.ok(size(part.data) <= STATE_TRANSPORT_READ_CHARS * 4);
    output.push(part.data);
  }
  const text = output.join('');
  assert.equal(size(text), manifest.bytes);
  if (manifest.sha256) assert.equal(hash(text), manifest.sha256);
  return JSON.parse(text);
}

test('bounded transport reads legacy and 750 kB rows then atomically round-trips a 4.3 MB Unicode document', async () => {
  const db = await setup(), legacy = { rev: 1, note: 'Původní zápis 🧘🏽'.repeat(5000) };
  await db.prepare('INSERT INTO state VALUES (?,?,?,?)').bind('a', JSON.stringify(legacy), 5, 1).run();
  assert.deepEqual(await receive(db), legacy);
  const old = { rev: 2, note: '🌲ž'.repeat(250000) };
  await writeStateDocument(db, 'a', encodeState(old), { expectedVersion: 5 });
  assert.deepEqual(await receive(db), old);
  const doc = { rev: 3, note: 'Příliš žluťoučký 🧘🏽🌲'.repeat(120000) };
  const upload = await begin(db, doc, { baseVersion: 6, options: { checkRev: true } });
  assert.ok(size(upload.text) > 4300000);
  await fill(db, upload);
  assert.deepEqual(await receive(db), old);
  const receipt = await call(db, 'commit', { uploadId: upload.uploadId });
  assert.equal(receipt.status, 200); assert.equal(receipt.version, 7);
  assert.deepEqual(await receive(db), doc);
  assert.deepEqual((await readStateDocument(db, 'a')).doc, doc);
  assert.equal(db._raw.prepare('SELECT doc FROM state').get().doc, JSON.stringify(legacy));
  assert.equal(db._raw.prepare('SELECT count(*) AS n FROM state_upload_parts').get().n, 0);
});

test('one query reads a committed slice and a stale or missing slice cannot fall back to legacy data', async () => {
  const db = await setup();
  await db.prepare('INSERT INTO state VALUES (?,?,?,?)').bind('a', '{"note":"legacy"}', 1, 1).run();
  const doc = { note: 'current' };
  await writeStateDocument(db, 'a', encodeState(doc), { expectedVersion: 1 });
  const prepare = db.prepare.bind(db);
  let queries = 0;
  db.prepare = sql => { queries++; return prepare(sql); };
  const action = 'read&version=2&part=0&offset=1';
  const slice = await call(db, action);
  assert.equal(slice.data, JSON.stringify(doc));
  assert.equal(queries, 1);
  assert.equal((await call(db, 'read&version=1&part=0&offset=1')).status, 409);
  await db.prepare('DELETE FROM state_chunks WHERE user_id=?').bind('a').run();
  assert.equal((await call(db, action)).code, 'corrupt');
});

test('one bounded read per uploaded part, with legacy readers and larger storage rows still supported', async () => {
  const db = await setup();
  const doc = { rev: 1, note: 'x'.repeat(4_300_000) + 'č🙂'.repeat(5000) };
  const upload = await begin(db, doc, { baseVersion: 0 });
  await fill(db, upload);
  assert.equal((await call(db, 'commit', { uploadId: upload.uploadId })).status, 200);
  const legacy = await call(db, 'manifest');
  assert.ok(legacy.chunks.length > 5 * upload.parts.length);
  assert.ok(legacy.chunks.every(c => c.length <= STATE_TRANSPORT_READ_CHARS && !c.whole));
  const reads = [];
  const fetcher = async (path, init) => {
    const url = new URL(path, 'https://test.invalid');
    const res = await handleStateTransport(new Request(url, init), { db, userId: 'a' });
    if (url.searchParams.get('action') === 'read') {
      const { data } = await res.clone().json();
      assert.ok(size(data) <= STATE_TRANSPORT_PART_BYTES);
      reads.push(data);
    }
    return res;
  };
  const get = async () => (await (await stateTransportFetch('/api/state', {}, fetcher)).json()).doc;
  assert.deepEqual(await get(), doc);
  assert.equal(reads.length, upload.parts.length);
  const larger = { rev: 2, note: '🍀'.repeat(206000) };
  await writeStateDocument(db, 'a', encodeState(larger), { expectedVersion: 1 });
  assert.deepEqual(await get(), larger);
  assert.equal((await call(db, 'read&version=1&part=0&offset=1&whole=1')).status, 409);
  // Even a direct request cannot make a Worker return a 750 kB row.
  const oversized = await call(db, 'read&version=2&part=0&offset=1&whole=1');
  assert.ok(oversized.status !== 200 || size(oversized.data) <= STATE_TRANSPORT_PART_BYTES);
});

test('interrupted upload, expired token and replacement start preserve the previous document', async () => {
  const db = await setup(), old = { rev: 1, note: 'saved' };
  await writeStateDocument(db, 'a', encodeState(old));
  const pending = await begin(db, { rev: 2, note: 'x'.repeat(400000) }, { baseVersion: 1 });
  const data = pending.parts[0];
  await call(db, 'part', { uploadId: pending.uploadId, part: 0, data, sha256: hash(data) });
  assert.equal((await call(db, 'commit', { uploadId: pending.uploadId })).code, 'transport-incomplete');
  assert.deepEqual(await receive(db), old);
  db._raw.prepare('UPDATE state_uploads SET created_at=0').run();
  assert.equal((await call(db, 'part', { uploadId: pending.uploadId, part: 0, data, sha256: hash(data) })).status, 409);
  const next = await begin(db, { rev: 3, note: 'next' }, { baseVersion: 1 });
  assert.equal(db._raw.prepare('SELECT count(*) AS n FROM state_upload_parts').get().n, 0);
  assert.equal((await call(db, 'commit', { uploadId: pending.uploadId })).status, 409);
  await fill(db, next);
  assert.equal((await call(db, 'commit', { uploadId: next.uploadId })).status, 200);
  assert.deepEqual(await receive(db), { rev: 3, note: 'next' });
});

test('concurrent duplicate commits are idempotent and cannot remove the winning chunks', async () => {
  const db = await setup(), doc = { rev: 1, note: '🌲'.repeat(150000) };
  const upload = await begin(db, doc); await fill(db, upload);
  const prepare = db.prepare.bind(db);
  let release; const gate = new Promise(resolve => { release = resolve; }); let seen = 0;
  db.prepare = sql => {
    const stmt = prepare(sql);
    if (!sql.startsWith('SELECT token,base_version,metadata,created_at FROM state_uploads')) return stmt;
    return { ...stmt, bind(...args) {
      const bound = stmt.bind(...args);
      return { ...bound, async first() { const row = await bound.first(); if (++seen === 2) release(); await gate; return row; } };
    } };
  };
  const receipts = await Promise.all([call(db, 'commit', { uploadId: upload.uploadId }), call(db, 'commit', { uploadId: upload.uploadId })]);
  db.prepare = prepare;
  assert.equal(seen, 2);
  assert.ok(receipts.every(receipt => receipt.status === 200 && receipt.version === 1));
  assert.deepEqual(await receive(db), doc);
  assert.equal((await call(db, 'commit', { uploadId: upload.uploadId })).version, 1);
  assert.deepEqual((await readStateDocument(db, 'a')).doc, doc);
});

test('stale compare-and-swap, revisions and mixed-version reads fail without overwriting', async () => {
  const db = await setup(); await writeStateDocument(db, 'a', encodeState({ rev: 10, note: 'old' }));
  const text = JSON.stringify({ rev: 9 });
  assert.equal((await call(db, 'start', { rev: 9, parts: 1, bytes: size(text), sha256: hash(text) }, 'a', { checkRev: true })).status, 409);
  const pending = await begin(db, { rev: 11, note: 'pending' }, { options: { checkRev: true } }); await fill(db, pending);
  const newer = { rev: 12, note: 'newer' }; await writeStateDocument(db, 'a', encodeState(newer), { expectedVersion: 1 });
  assert.equal((await call(db, 'commit', { uploadId: pending.uploadId })).code, 'conflict');
  assert.equal((await call(db, 'read&version=1&part=0&offset=1')).status, 409);
  assert.deepEqual(await receive(db), newer);
});

test('checksums, UTF-8 limits, declared totals and account boundaries are enforced before commit', async () => {
  const db = await setup(), upload = await begin(db, { rev: 1, note: 'private A' });
  const data = upload.parts[0], body = { uploadId: upload.uploadId, part: 0, data, sha256: hash(data) };
  assert.equal((await call(db, 'part', { ...body, sha256: '0'.repeat(64) })).code, 'transport-checksum');
  assert.equal((await call(db, 'part', body, 'b')).status, 409);
  assert.equal((await call(db, 'commit', { uploadId: upload.uploadId }, 'b')).status, 409);
  const huge = 'ž'.repeat(STATE_TRANSPORT_PART_BYTES);
  assert.equal((await call(db, 'part', { ...body, data: huge, sha256: hash(huge) })).status, 413);
  const excess = data + 'x';
  assert.equal((await call(db, 'part', { ...body, data: excess, sha256: hash(excess) })).status, 409);
  assert.equal((await call(db, 'start', { rev: 1, parts: 60, bytes: STATE_LIMIT + 1, sha256: hash(data) })).status, 413);
  assert.equal((await call(db, 'manifest', undefined, 'b')).empty, true);
  await fill(db, upload); assert.equal((await call(db, 'commit', { uploadId: upload.uploadId })).status, 200);
  assert.equal((await call(db, 'read&version=1&part=0&offset=1', undefined, 'b')).status, 409);
});

test('failed commit rolls back chunks, head, sharing metadata and receipt, retaining upload for retry', async () => {
  const db = await setup(), old = { rev: 1, note: 'old' };
  await writeStateDocument(db, 'a', encodeState(old));
  db._raw.exec("CREATE TABLE marker(value TEXT); INSERT INTO marker VALUES('before')");
  const options = { prepareMetadata: body => ({ share: body.share }), extraStatements: (metadata, guard, id, token) => [db.prepare(`UPDATE marker SET value=? WHERE ${guard}`).bind(metadata.share, id, token)] };
  const doc = { rev: 2, note: 'x'.repeat(400000) }, upload = await begin(db, doc, { baseVersion: 1, extra: { share: 'after' }, options });
  await fill(db, upload);
  db._raw.exec("CREATE TRIGGER fail_commit BEFORE INSERT ON state_chunks WHEN NEW.part=1 BEGIN SELECT RAISE(ABORT,'fixture failure'); END");
  assert.equal((await call(db, 'commit', { uploadId: upload.uploadId }, 'a', options)).status, 500);
  assert.deepEqual(await receive(db), old);
  assert.equal(db._raw.prepare('SELECT value FROM marker').get().value, 'before');
  assert.equal(db._raw.prepare('SELECT count(*) AS n FROM state_transport_receipts').get().n, 0);
  assert.equal(db._raw.prepare('SELECT count(*) AS n FROM state_uploads').get().n, 1);
  db._raw.exec('DROP TRIGGER fail_commit');
  assert.equal((await call(db, 'commit', { uploadId: upload.uploadId }, 'a', options)).status, 200);
  assert.equal(db._raw.prepare('SELECT value FROM marker').get().value, 'after');
  assert.deepEqual(await receive(db), doc);
});

function proposal(parts, baseVersion) {
  const text = parts.join('');
  return { baseVersion, rev: baseVersion + 1, bytes: size(text), sha256: hash(text), parts: parts.length,
    partHashes: parts.map(part => ({ bytes: size(part), sha256: hash(part) })) };
}

test('only committed parts of the same account and write token can be reused', async () => {
  const db = await setup(), doc = { note: 'alpha' };
  for (const [userId, note] of [['a', 'alpha'], ['b', 'bravo']]) {
    const upload = await begin(db, { note }, { userId });
    await fill(db, upload);
    assert.equal((await call(db, 'commit', { uploadId: upload.uploadId }, userId)).version, 1);
  }
  const body = proposal([JSON.stringify(doc)], 1);
  assert.deepEqual((await call(db, 'start', body, 'b')).reused, []);
  const started = await call(db, 'start', body);
  assert.deepEqual(started.reused, [0]);
  // Even an all-reused upload cannot commit over a newer legacy write.
  const direct = { note: 'delta' };
  await writeStateDocument(db, 'a', encodeState(direct), { expectedVersion: 1 });
  assert.equal((await call(db, 'commit', { uploadId: started.uploadId })).status, 409);
  assert.deepEqual((await call(db, 'start', { ...body, baseVersion: 2 })).reused, []);
  assert.deepEqual(await receive(db), direct);
});

test('invalid proposals do not replace a pending upload or enable reuse', async () => {
  const db = await setup(), doc = { note: 'pending' }, pending = await begin(db, doc);
  await fill(db, pending);
  const body = proposal([JSON.stringify(doc)], 0), [part] = body.partHashes;
  for (const partHashes of [null, [], [part, part], [null], [{ ...part, bytes: 1 }], [{ ...part, sha256: [part.sha256] }]]) {
    assert.equal((await call(db, 'start', { ...body, partHashes })).code, 'transport-start');
  }
  assert.equal((await call(db, 'commit', { uploadId: pending.uploadId })).version, 1);
  const wrong = proposal([JSON.stringify(doc) + ' '], 1);
  wrong.partHashes[0].sha256 = part.sha256;
  assert.equal((await call(db, 'start', wrong)).code, 'transport-start');
  wrong.sha256 = part.sha256;
  assert.deepEqual((await call(db, 'start', wrong)).reused, []);
  const replacement = await call(db, 'start', { ...body, baseVersion: 1 });
  assert.deepEqual(replacement.reused, [0]);
  await fill(db, { uploadId: replacement.uploadId, parts: [JSON.stringify({ note: 'changed' })] });
  assert.equal((await call(db, 'commit', { uploadId: replacement.uploadId })).status, 409);
  assert.deepEqual(await receive(db), doc);
});

test('reordered, repeated and removed parts apply atomically with metadata, even on a lost receipt', async () => {
  const db = await setup(), first = ['{"text":"', 'one', 'two', 'one', '"}'];
  const initial = await call(db, 'start', proposal(first, 0));
  await fill(db, { uploadId: initial.uploadId, parts: first });
  assert.equal((await call(db, 'commit', { uploadId: initial.uploadId })).version, 1);
  const next = [first[0], 'two', 'two', first[4]];
  const options = { prepareMetadata: body => ({ share: body.share }), extraStatements: (metadata, guard, id, token) => [
    db.prepare(`INSERT INTO marker SELECT ? WHERE ${guard}`).bind(metadata.share, id, token)] };
  db._raw.exec("CREATE TABLE marker(value TEXT); CREATE TRIGGER reject_share BEFORE INSERT ON marker BEGIN SELECT RAISE(ABORT,'rollback'); END");
  const started = await call(db, 'start', { ...proposal(next, 1), share: 'updated' }, 'a', options);
  assert.deepEqual(started.reused, [0, 1, 2, 3]);
  const commit = () => call(db, 'commit', { uploadId: started.uploadId }, 'a', options);
  assert.equal((await commit()).status, 500);
  assert.deepEqual(await receive(db), { text: 'onetwoone' });
  assert.equal(db._raw.prepare('SELECT count(*) AS n FROM state_part_index i JOIN state_documents d USING(user_id,write_token)').get().n, 1);
  db._raw.exec('DROP TRIGGER reject_share');
  assert.equal((await commit()).version, 2);
  assert.equal((await commit()).version, 2);
  assert.deepEqual(await receive(db), { text: 'twotwo' });
  assert.deepEqual(db._raw.prepare('SELECT value FROM marker').all().map(row => row.value), ['updated']);
});

test('a variable-length Unicode edit near the beginning sends only changed content and leaves unchanged rows alone', async () => {
  const db = await setup();
  const notes = Array.from({ length: 24000 }, (_, i) => ({ i, value: hash(String(i)) + ' 🌲' }));
  const sent = [], saved = [];
  const fetcher = async (path, init) => {
    const url = new URL(path, 'https://test.invalid');
    const action = url.searchParams.get('action');
    if (action === 'part') sent.push(JSON.parse(init.body).part);
    const result = await handleStateTransport(new Request(url, init), { db, userId: 'a', checkRev: true });
    if (action === 'start') saved.push((await result.clone().json()).reused || []);
    return result;
  };
  const write = async (doc, baseVersion) => {
    const res = await stateTransportFetch('/api/state', { method: 'PUT', body: JSON.stringify({ doc, baseVersion }) }, fetcher);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).version, baseVersion + 1);
  };
  await write({ rev: 1, notes }, 0);
  assert.ok(sent.length > 10);
  db._raw.exec("CREATE TABLE changed(part INTEGER); CREATE TRIGGER watch_updates AFTER UPDATE ON state_chunks BEGIN INSERT INTO changed VALUES(NEW.part); END");
  sent.length = 0;
  notes[2].value += ' delší text \uFEFF🪶';
  const next = { rev: 2, notes };
  await write(next, 1);
  assert.ok(saved[1].length > 8);
  assert.deepEqual(sent, [0]);
  assert.deepEqual(db._raw.prepare('SELECT part FROM changed').all().map(row => row.part), [0]);
  const get = await stateTransportFetch('/api/state', {}, fetcher);
  assert.deepEqual((await get.json()).doc, next);
});

test('schema memoization coalesces requests and retries initialization after failure', async () => {
  const db = makeD1(), batch = db.batch.bind(db); let calls = 0;
  db.batch = async statements => { calls++; if (calls === 1) throw new Error('transient'); return batch(statements); };
  await assert.rejects(ensureStateTransport(db), /transient/);
  await Promise.all([ensureStateTransport(db), ensureStateTransport(db), ensureStateTransport(db)]);
  assert.equal(calls, 3); // failed state schema, successful state schema, transport schema.
  await ensureStateTransport(db); assert.equal(calls, 3);
});
