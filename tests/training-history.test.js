import test from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './helpers/env.js';
import { ensureStateTransport } from '../src/shared/product/stateTransportServer.js';
import { ensureTrainingHistory, stageHistoryPage, historyCommit, prepareTrainingHistory, readTrainingHistory,
  historyWindow, forgetHistory } from '../src/shared/product/trainingHistoryServer.js';
import { exportAccountRecords } from '../src/shared/product/accountBackup.js';
import { handleTrainingFeedback } from '../src/shared/product/trainingFeedbackServer.js';

const guard = 'EXISTS(SELECT 1 FROM state_documents WHERE user_id=? AND write_token=?)';
const plan = { plans: [{ id: 'p', sessions: [{ id: 'slot', templateId: 't' }] }],
  templates: [{ id: 't', blocks: [{ exId: 'ex', measurementType: 'REPS_ONLY' }] }] };
const entry = { id: 'old', planId: 'p', templateId: 't', planSessionId: 'slot', date: '2026-03-29', endedAt: 123,
  note: 'PRIVATE', painJoints: ['PRIVATE'], coachMessage: 'See this', blocks: [
    { id: 'block', exId: 'ex', note: 'PRIVATE', sets: [{ completed: true, rir: 0, actual: { reps: 8, note: 'PRIVATE' } }] },
    { id: 'another', exId: 'PRIVATE', sets: [] },
  ] };
const summary = JSON.stringify({ training: { sessions: [] } });
const hash = async text => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).toString('hex');
const digest = await hash(await hash(JSON.stringify([entry])));
const info = { digest, pages: 1, revision: 5 };
const upload = { page: 0, uploadId: 'staged', sessions: [entry] };
const get = (db, userId = 'c', page = 0) => readTrainingHistory(
  new Request('https://example.test/coach?page=' + page + '&digest=' + digest + '&revision=5'), db, userId);

async function fixture(t) {
  const db = makeD1();
  t.after(() => db._raw.close());
  await ensureTrainingHistory(db);
  await ensureStateTransport(db);
  await db.exec(`CREATE TABLE plans(user_id TEXT PRIMARY KEY,doc TEXT,updated_at INTEGER);
    CREATE TABLE members(user_id TEXT PRIMARY KEY,email TEXT,share TEXT,joined_at INTEGER,name TEXT,modules TEXT);
    CREATE TABLE client_identity_bindings(user_id TEXT PRIMARY KEY,email TEXT);
    CREATE TABLE client_access_revocations(user_id TEXT PRIMARY KEY,blocked INTEGER);
    INSERT INTO client_identity_bindings VALUES('c','c@example.test');
    INSERT INTO state_documents VALUES('c',1,1,1,1,1,'x','live')`);
  await db.prepare('INSERT INTO members VALUES(?,?,?,1,NULL,NULL)').bind('c','c@example.test',summary).run();
  await db.prepare('INSERT INTO plans VALUES(?,?,5)').bind('c',JSON.stringify(plan)).run();
  const prepared = await prepareTrainingHistory(db, 'c', info, summary);
  assert.equal(prepared.reuse, null);
  await db.prepare("INSERT INTO state_uploads VALUES('c','staged',0,1,1,1,'x',?,1)")
    .bind(JSON.stringify({ trainingHistory: prepared })).run();
  return db;
}

async function publish(db, token = 'live', metadata = info) {
  return db.batch(await historyCommit(db, guard, 'c', token, 'staged', metadata, summary));
}

test('history remains private until atomic publish, with one immutable sanitized row per page', async t => {
  const db = await fixture(t);
  await assert.rejects(publish(db), { status: 409 });
  await assert.rejects(stageHistoryPage(db, 'other', upload), { status: 409 });
  await assert.rejects(stageHistoryPage(db, 'c', { ...upload, sessions: [{ ...entry, templateId:'other' }] }), { status: 400 });
  await assert.rejects(stageHistoryPage(db, 'c', { ...upload, sessions: [{ ...entry, endedAt:null }] }), { status: 400 });
  await stageHistoryPage(db, 'c', upload);
  await stageHistoryPage(db, 'c', upload);
  await assert.rejects(stageHistoryPage(db, 'c', { ...upload, sessions: [{ ...entry, coachMessage: 'late edit' }] }), { status: 409 });
  assert.equal((await get(db)).status, 409);
  await assert.rejects(publish(db, 'live', { ...info, digest: '0'.repeat(64) }), { status: 409 });
  await publish(db, 'wrong');
  assert.equal((await get(db)).status, 409);
  await publish(db);
  const response = await get(db);
  assert.match(response.headers.get('Cache-Control'), /no-store/);
  const body = await response.json();
  assert.equal(body.total, 1);
  assert.equal(body.sessions[0].blocks[0].sets[0].rir, 0);
  assert.equal(body.sessions[0].coachMessage, 'See this');
  assert.ok(!JSON.stringify(body).includes('PRIVATE'));
  assert.ok(!JSON.stringify(db._raw.prepare('SELECT * FROM training_history_pages').all()).includes('PRIVATE'));
  assert.equal((await get(db,'c',1)).status, 409);
  assert.equal((await get(db,'c',-1)).status, 400);
  assert.equal((await get(db,'other')).status, 409);
  assert.equal((await prepareTrainingHistory(db, 'c', info, summary)).reuse, 'staged');
  assert.equal(await prepareTrainingHistory(db, 'c', info, null), null);
  await db.batch(forgetHistory(db, guard, 'c', 'wrong'));
  assert.equal((await get(db)).status, 200);
  await db.batch(forgetHistory(db, guard, 'c', 'live'));
  assert.equal((await get(db)).status, 409);
  assert.equal(db._raw.prepare('SELECT COUNT(*) AS n FROM training_history_pages').get().n, 0);
});

test('plan, owner binding, consent, revocation and committed state stay authoritative on every read and export', async t => {
  const db = await fixture(t);
  await stageHistoryPage(db, 'c', upload);
  await publish(db);
  const request = new Request('https://example.test/feedback', { method: 'PUT', body: JSON.stringify({
    sessionId: 'old', planId: 'p', planSessionId: 'slot', templateId: 't', endedAt: 123, message: 'Older result', expectedUpdatedAt: null,
  }) });
  assert.equal((await handleTrainingFeedback(request, { db, userId: 'c', coach: true })).status, 200);
  const backup = () => exportAccountRecords({ db, userId: 'c', actor: 'client:c', role: 'client' });
  assert.equal((await backup()).sections.training_feedback[0].message, 'Older result');
  assert.equal((await backup()).sections.visibleTargets, undefined);
  for (const [sql, restore] of [
    ["UPDATE members SET share=NULL", () => db._raw.prepare("UPDATE members SET share=?").run(summary)],
    ["UPDATE plans SET updated_at=6", () => db._raw.exec("UPDATE plans SET updated_at=5")],
    ["UPDATE client_identity_bindings SET email='other@example.test'", () => db._raw.exec("UPDATE client_identity_bindings SET email='c@example.test'")],
    ["INSERT INTO client_access_revocations VALUES('c',1)", () => db._raw.exec("DELETE FROM client_access_revocations WHERE user_id='c'")],
    ["UPDATE state_documents SET write_token='next'", () => db._raw.exec("UPDATE state_documents SET write_token='live'")],
  ]) {
    db._raw.exec(sql);
    assert.equal((await get(db)).status, 409);
    assert.deepEqual((await backup()).sections.training_feedback, []);
    restore();
    assert.equal((await get(db)).status, 200);
  }
});

test('history dates for coach cover fourteen Prague calendar days across a clock change', () => {
  const window = historyWindow({ history_digest: digest, history_dates: '["2026-03-16","2026-03-17","2026-03-29","2026-03-29","2026-04-02",""]',
    history_pages: 1, plan_updated_at: 5 }, Date.parse('2026-03-29T22:30:00Z'));
  assert.equal(window.from, '2026-03-17');
  assert.equal(window.through, '2026-03-30');
  assert.equal(window.latest, '2026-03-29');
  assert.deepEqual(window.week, ['2026-03-17', '2026-03-29', '2026-03-29']);
});
