import test from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './helpers/env.js';
import { ensureTrainingHistory } from '../src/shared/product/trainingHistoryServer.js';
import { exportAccountRecords } from '../src/shared/product/accountBackup.js';
import { handleTrainingFeedback, visibleTrainingFeedback } from '../src/shared/product/trainingFeedbackServer.js';

const target = { sessionId: 'session', planId: 'plan', planSessionId: 'slot', templateId: 'template', endedAt: 12 };
const comment = { ...target, message: 'Keep the tempo', expectedUpdatedAt: null };
const plan = JSON.stringify({
  plans: [{ id: 'plan', sessions: [{ id: 'slot', templateId: 'template' }] }],
  templates: [{ id: 'template', blocks: [] }],
});
const share = (overrides = {}) => JSON.stringify({ training: { sessions: [{
  id: 'session', planId: 'plan', planSessionId: 'slot', templateId: 'template', endedAt: 12,
  note: 'PRIVATE', coachMessage: 'Member message', ...overrides,
}] } });

async function setup() {
  const db = makeD1();
  await db.exec(`CREATE TABLE members(user_id TEXT PRIMARY KEY, email TEXT, share TEXT);
    CREATE TABLE client_identity_bindings(user_id TEXT PRIMARY KEY, email TEXT);
    CREATE TABLE client_access_revocations(user_id TEXT PRIMARY KEY, blocked INTEGER);
    CREATE TABLE plans(user_id TEXT PRIMARY KEY, doc TEXT, updated_at INTEGER);`);
  for (const id of ['one', 'two']) {
    const email = id + '@example.test';
    await db.prepare('INSERT INTO members VALUES(?,?,?)').bind(id, ' ' + email.toUpperCase() + ' ', share()).run();
    await db.prepare('INSERT INTO client_identity_bindings VALUES(?,?)').bind(id, email).run();
    await db.prepare('INSERT INTO plans VALUES(?,?,?)').bind(id, plan, 1).run();
  }
  return db;
}

async function call(db, body, { userId = 'one', coach = true, method = body === undefined ? 'GET' : 'PUT' } = {}) {
  const request = new Request('https://test.invalid/api/training-feedback', {
    method, body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
  const response = await handleTrainingFeedback(request, { db, userId, coach });
  assert.match(response.headers.get('Cache-Control'), /no-store/);
  const result = await response.json();
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE|Member message|@example/);
  return { status: response.status, ...result };
}

test('only the coach can reply, and the client sees just the comment on their own result', async () => {
  const db = await setup();
  assert.equal((await call(db, comment, { coach: false })).status, 405);
  assert.equal((await call(db, comment, { method: 'POST' })).status, 405);
  assert.equal((await call(db, undefined, { userId: 'absent' })).status, 404);
  assert.deepEqual((await call(db)).feedback, []);
  const saved = await call(db, { ...comment, message: '  Good\r\nwork  ' });
  assert.equal(saved.status, 200);
  const updatedAt = saved.feedback[0].updatedAt;
  assert.ok(updatedAt > 0);
  assert.deepEqual(saved.feedback, [{ ...target, message: 'Good\nwork', updatedAt }]);
  assert.deepEqual(await call(db, undefined, { coach: false }), saved);
  assert.deepEqual((await call(db, undefined, { coach: false, userId: 'two' })).feedback, []);
  const rows = (await db.prepare("SELECT * FROM training_feedback WHERE user_id='one'").all()).results;
  assert.deepEqual(visibleTrainingFeedback(rows, share(), plan), saved.feedback);
  assert.deepEqual(visibleTrainingFeedback(rows, null, plan), []);
  assert.deepEqual(visibleTrainingFeedback(rows, share(), 'null'), []);
});

test('exports include only a currently visible reply for the correct member', async () => {
  const db = await setup();
  await db.exec('ALTER TABLE members ADD COLUMN name TEXT; ALTER TABLE members ADD COLUMN modules TEXT; ALTER TABLE members ADD COLUMN joined_at INTEGER');
  const backup = async (id, role = 'client') =>
    (await exportAccountRecords({db, userId:id, actor:role + ':' + id, role})).sections.training_feedback;
  assert.equal((await call(db, comment)).status, 200);
  assert.equal((await backup('one'))[0].message, comment.message);
  assert.deepEqual(await backup('two'), []);
  assert.equal((await backup('primary', 'main'))[0].user_id, 'one');
  await db.exec("UPDATE members SET share=NULL WHERE user_id='one'");
  assert.deepEqual(await backup('one'), []);
  assert.deepEqual(await backup('primary', 'main'), []);
});

test('feedback rejects malformed, oversized, empty or unscoped writes before storage', async () => {
  const db = await setup();
  for (const extra of [
    { userId: 'two' }, { note: 'PRIVATE' }, { message: '  \t ' }, { message: '\0' },
    { message: '<b>markup</b>' }, { message: 'x'.repeat(1501) }, { message: ['text'] },
    { expectedUpdatedAt: undefined }, { expectedUpdatedAt: '1' }, { sessionId: null },
    { endedAt: null }, { endedAt: 0 }, { templateId: ' ' },
  ]) assert.equal((await call(db, { ...comment, ...extra })).status, 400);
  assert.equal((await call(db, '{')).status, 400);
  assert.equal((await call(db, 'x'.repeat(25 * 1024))).status, 413);
  assert.deepEqual((await call(db)).feedback, []);
  const message = '🌱'.repeat(1500);
  assert.equal((await call(db, { ...comment, message })).feedback[0].message, message);
});

test('concurrent creates and edits have exactly one winner, even within one millisecond', async t => {
  const db = await setup();
  t.mock.method(Date, 'now', () => 100);
  for (const expectedUpdatedAt of [null, 100]) {
    const responses = await Promise.all(['One', 'Two'].map(message => call(db, { ...comment, message, expectedUpdatedAt })));
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
    const saved = responses.find(r => r.ok);
    assert.equal(saved.feedback.length, 1);
    assert.equal(saved.feedback[0].updatedAt, expectedUpdatedAt ? 101 : 100);
    assert.deepEqual(await call(db), saved);
  }
  assert.equal((await call(db, { ...comment, expectedUpdatedAt: 100 })).status, 409);
});

test('feedback follows the exact shared completion, never a new use of old IDs or a withdrawn plan', async () => {
  const db = await setup();
  const saved = await call(db, comment);
  const edit = { ...comment, expectedUpdatedAt: saved.feedback[0].updatedAt };
  for (const replacement of [
    null, '{', '{}', share({ id: 'different' }), share({ planId: 'different' }),
    share({ planSessionId: 'different' }), share({ templateId: 'different' }),
    share({ endedAt: null }), share({ endedAt: 13 }),
  ]) {
    await db.prepare("UPDATE members SET share=? WHERE user_id='one'").bind(replacement).run();
    assert.deepEqual((await call(db)).feedback, []);
    assert.deepEqual((await call(db, undefined, { coach: false })).feedback, []);
    assert.equal((await call(db, edit)).status, 409);
  }
  const later = await call(db, { ...comment, endedAt: 13, message: 'Later' });
  assert.deepEqual(later.feedback.map(f => f.message), ['Later']);
  await db.prepare("UPDATE members SET share=? WHERE user_id='one'").bind(share()).run();
  assert.deepEqual(await call(db), saved);
  await db.exec("UPDATE plans SET doc='null', updated_at=2 WHERE user_id='one'");
  assert.deepEqual((await call(db)).feedback, []);
  assert.equal((await call(db, edit)).status, 409);
});

test('membership, assignment and share are rechecked atomically at the write', async () => {
  for (const sql of [
    "UPDATE members SET share=NULL WHERE user_id='one'",
    "UPDATE plans SET updated_at=2 WHERE user_id='one'",
    "UPDATE plans SET doc='null' WHERE user_id='one'",
    "INSERT INTO client_access_revocations VALUES('one',1)",
    "DELETE FROM members WHERE user_id='one'",
    "UPDATE client_identity_bindings SET email='other@example.test' WHERE user_id='one'",
  ]) {
    for (const editing of [false, true]) {
      const db = await setup();
      // Install tables before intercepting the transaction. This test must
      // race the write itself, after the permission snapshot was read.
      await ensureTrainingHistory(db);
      const expectedUpdatedAt = editing ? (await call(db, comment)).feedback[0].updatedAt : null;
      const batch = db.batch.bind(db);
      db.batch = statements => {
        db.batch = batch;
        db._raw.exec(sql);
        return batch(statements);
      };
      assert.equal((await call(db, { ...comment, message: 'Race', expectedUpdatedAt })).status, 409);
      assert.equal(db._raw.prepare("SELECT COUNT(*) AS n FROM training_feedback WHERE message='Race'").get().n, 0);
      const view = await call(db, undefined, { coach: false });
      if (/revocations|DELETE FROM members|identity_bindings/.test(sql)) assert.equal(view.status, 404);
      else if (!sql.includes('SET updated_at=2')) assert.deepEqual(view.feedback, []);
    }
  }
});
