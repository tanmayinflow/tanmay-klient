import test from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './helpers/env.js';
import { ensurePlanAcknowledgements, handlePlanAcknowledgements } from '../src/shared/product/planAcknowledgementServer.js';
import { planAnswers, planQuestion } from '../src/shared/product/planAnswers.js';
import { receiveDelivery } from '../src/training/deliveryStore.js';

const base = { planId: 'first', revision: 10, expectedUpdatedAt: null, kind: 'understood', message: '' };
const question = { ...base, kind: 'question', message: 'Where do I begin?' };
const bundle = JSON.stringify({ plans: [{ id: 'first', name: 'PRIVATE' }, { id: 'second' }] });

async function fixture(t) {
  const db = makeD1();
  t.after(() => db._raw.close());
  await db.exec(`CREATE TABLE members(user_id TEXT PRIMARY KEY, email TEXT);
    CREATE TABLE client_identity_bindings(user_id TEXT PRIMARY KEY, email TEXT);
    CREATE TABLE client_access_revocations(user_id TEXT PRIMARY KEY, blocked INTEGER);`);
  await ensurePlanAcknowledgements(db);
  for (const id of ['one', 'two']) {
    const email = id + '@example.test';
    await db.prepare('INSERT INTO members VALUES(?,?)').bind(id, ' ' + email.toUpperCase() + ' ').run();
    await db.prepare('INSERT INTO client_identity_bindings VALUES(?,?)').bind(id, email).run();
    await db.prepare('INSERT INTO plans VALUES(?,?,?)').bind(id, bundle, 10).run();
  }
  return db;
}

async function call(db, body, { userId = 'one', coach = false, method = body === undefined ? 'GET' : 'PUT' } = {}) {
  const request = new Request('https://test.invalid/api/plan/acknowledgements', {
    method, body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'Content-Type': 'application/json' },
  });
  const reply = await handlePlanAcknowledgements(request, { db, userId, coach });
  assert.match(reply.headers.get('Cache-Control'), /no-store/);
  const result = await reply.json();
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE|@example/);
  return { status: reply.status, ...result };
}

test('device receipt never acknowledges understanding, and only the client may answer for each assigned plan', async t => {
  const db = await fixture(t);
  const empty = { status: 200, ok: true, revision: 10, answers: [] };
  assert.equal((await receiveDelivery(db, 'one', 10)).status, 200);
  assert.deepEqual(await call(db), empty);
  assert.equal((await call(db, base, { coach: true })).status, 405);
  assert.equal((await call(db, base, { method: 'POST' })).status, 405);
  assert.equal((await call(db, undefined, { userId: 'absent' })).status, 404);
  assert.equal((await call(db, { ...base, planId: 'other' })).status, 409);
  assert.equal((await call(db, { ...base, revision: 9 })).status, 409);
  const first = await call(db, base);
  assert.equal(first.status, 200);
  assert.equal(first.answers[0].kind, 'understood');
  const second = await call(db, { ...question, planId: 'second' });
  assert.equal(second.answers.length, 2);
  assert.equal(second.answers[1].message, question.message);
  assert.deepEqual(await call(db, undefined, { coach: true }), second);
  assert.deepEqual(await call(db, undefined, { userId: 'two' }), empty);
});

test('updates use the previous answer revision and an old device cannot overwrite a question', async t => {
  const db = await fixture(t);
  const first = await call(db, { ...question, message: '  One\r\ntwo   ' });
  assert.equal(first.answers[0].message, 'One\ntwo');
  const expectedUpdatedAt = first.answers[0].updatedAt;
  assert.equal((await call(db, base)).status, 409);
  const saved = await call(db, { ...base, expectedUpdatedAt });
  assert.equal(saved.answers[0].message, '');
  assert.ok(saved.answers[0].updatedAt > expectedUpdatedAt);
  assert.equal((await call(db, { ...question, expectedUpdatedAt })).status, 409);
  assert.deepEqual(await call(db), saved);
  db._raw.exec("UPDATE plans SET updated_at=11 WHERE user_id='one'");
  assert.deepEqual((await call(db)).answers, []);
  assert.equal((await call(db, base)).status, 409);
  assert.equal((await call(db, { ...question, revision: 11 })).status, 200);
  db._raw.exec("UPDATE plans SET doc='null', updated_at=12 WHERE user_id='one'");
  assert.deepEqual(await call(db), { status: 200, ok: true, revision: null, answers: [] });
  assert.equal((await call(db, { ...base, revision: 12 })).status, 409);
});

test('answer shape, plain text, and nonempty question are checked before any write', async t => {
  const db = await fixture(t);
  for (const invalid of [null, {}, { ...question, revision: 0 }, { ...base, message: 'hidden' },
    { ...question, message: '<p>markup</p>' }, { ...question, message: 'a'.repeat(501) }, { ...question, message: ' ' },
    { ...question, message: 'a\u0000' }, { ...question, userId: 'two' }, { ...question, expectedUpdatedAt: undefined },
    { ...base, kind: 'auto' }, '{']) {
    assert.equal((await call(db, invalid)).status, 400);
  }
  assert.equal((await call(db, 'a'.repeat(8193))).status, 413);
  assert.deepEqual((await call(db)).answers, []);
  assert.equal((await call(db, { ...question, message: 'ř'.repeat(500) })).status, 200);
});

test('a concurrent revocation, identity change or plan replacement prevents both insert and edit', async t => {
  for (const sql of [
    "INSERT INTO client_access_revocations VALUES('one',1)",
    "DELETE FROM members WHERE user_id='one'",
    "UPDATE client_identity_bindings SET email='other@example.test' WHERE user_id='one'",
    "UPDATE plans SET updated_at=11 WHERE user_id='one'",
    "UPDATE plans SET doc='null' WHERE user_id='one'",
  ]) {
    for (const edit of [false, true]) {
      const db = await fixture(t);
      const expectedUpdatedAt = edit ? (await call(db, base)).answers[0].updatedAt : null;
      const batch = db.batch.bind(db);
      db.batch = statements => {
        db.batch = batch;
        db._raw.exec(sql);
        return batch(statements);
      };
      assert.equal((await call(db, { ...question, expectedUpdatedAt })).status, 409);
      assert.equal(db._raw.prepare("SELECT COUNT(*) AS n FROM plan_acknowledgements WHERE kind='question'").get().n, 0);
      if (sql.includes('UPDATE plans')) assert.deepEqual((await call(db)).answers, []);
      else assert.equal((await call(db)).status, 404);
    }
  }
});

test('neither app accepts a stale, duplicate or unconfirmed answer as delivery', async () => {
  const answer = { kind: 'question', message: question.message, planId: 'first', updatedAt: 12 };
  const response = (answers, revision = 10) => Response.json({ ok: true, revision, answers });
  assert.deepEqual((await planAnswers(response([answer]), 10, question)).get('first'), answer);
  assert.equal(planQuestion('  a\r\nb '), 'a\nb');
  await assert.rejects(planAnswers(response([], 11), 10), /conflict/);
  await assert.rejects(planAnswers(response([answer, answer]), 10), /unavailable/);
  await assert.rejects(planAnswers(response([answer]), 10, base), /unconfirmed/);
  await assert.rejects(planAnswers(response([answer]), 10, { ...question, expectedUpdatedAt: 12 }), /unconfirmed/);
  await assert.rejects(planAnswers(response([]), 10, question), /unconfirmed/);
});
