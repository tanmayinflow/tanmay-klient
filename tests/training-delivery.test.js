import test from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './helpers/env.js';
import { readDelivery, receiveDelivery, writeDelivery } from '../src/training/deliveryStore.js';
import { deliveryIssues } from '../src/training/delivery.js';
import { assignedTrainingShare } from '../src/training/coachShare.js';
import { mergeFulfilment } from '../src/training/adapters.js';
import { applyPlanDates, clientSchedule, suggestPlanDates } from '../src/training/clientSchedule.js';

const slot = { id: 's', templateId: 't' };
const plan = { id: 'p', cz: 'Plan', sessions: [slot] };
const block = { exId: 'x', measurementType: 'REPS_ONLY', sets: [{ planned: { targetReps: 8 } }] };
const bundle = { v: 2, plans: [plan], templates: [{ id: 't', blocks: [block] }], exercises: [{ id: 'x' }] };
const result = { id: 'r', planId: plan.id, planSessionId: slot.id, templateId: slot.templateId,
  date: '2026-12-10', state: 'done', endedAt: 12, coachMessage: 'For coach', note: 'Private text' };

test('retries preserve first receipt for exactly one plan revision, including withdrawal', async t => {
  const db = makeD1();
  let now = 100;
  t.mock.method(Date, 'now', () => now++);
  const first = await writeDelivery(db, 'a', { doc: bundle, expectedUpdatedAt: null });
  const seen = await receiveDelivery(db, 'a', first.updated_at);
  assert.equal(seen.status, 200);
  assert.deepEqual(await receiveDelivery(db, 'a', first.updated_at), seen);
  assert.equal((await readDelivery(db, 'a')).received_at, seen.received_at);
  const withdrawn = await writeDelivery(db, 'a', { doc: null, expectedUpdatedAt: first.updated_at });
  assert.equal((await receiveDelivery(db, 'a', first.updated_at)).status, 409);
  assert.deepEqual(await readDelivery(db, 'a'), { doc: null, updated_at: withdrawn.updated_at, received_at: null });
  const next = await receiveDelivery(db, 'a', withdrawn.updated_at);
  assert.ok(next.received_at > seen.received_at);
  assert.equal((await receiveDelivery(db, 'a', first.updated_at)).status, 409);
  assert.equal((await readDelivery(db, 'a')).received_at, next.received_at);
});

test('the guarded plan write checks the current member binding on insert, update and withdrawal', async () => {
  const db = makeD1(), guard = { requireMember: true };
  await db.exec(`CREATE TABLE members(user_id TEXT PRIMARY KEY, email TEXT);
    CREATE TABLE client_identity_bindings(user_id TEXT PRIMARY KEY, email TEXT);
    CREATE TABLE client_access_revocations(user_id TEXT PRIMARY KEY, blocked INTEGER);
    INSERT INTO members VALUES ('a',' Owner@Example.test ');
    INSERT INTO client_identity_bindings VALUES ('a','other@example.test');`);
  const create = { doc: bundle, expectedUpdatedAt: null };
  assert.equal((await writeDelivery(db, 'a', create, guard)).status, 409);
  assert.equal((await readDelivery(db, 'a')).updated_at, null);
  await db.exec("UPDATE client_identity_bindings SET email='owner@example.test'");
  const first = await writeDelivery(db, 'a', create, guard);
  assert.equal(first.status, 200);
  const update = { doc: { ...bundle, at: 2 }, expectedUpdatedAt: first.updated_at };
  await db.exec("INSERT INTO client_access_revocations VALUES ('a',1)");
  assert.equal((await writeDelivery(db, 'a', update, guard)).status, 409);
  await db.exec("UPDATE client_access_revocations SET blocked=0");
  const second = await writeDelivery(db, 'a', update, guard);
  assert.equal(second.status, 200);
  await db.exec("DELETE FROM members WHERE user_id='a'");
  assert.equal((await writeDelivery(db, 'a', { doc: null, expectedUpdatedAt: second.updated_at }, guard)).status, 409);
  assert.deepEqual((await readDelivery(db, 'a')).doc, update.doc);
});

test('ambiguous plan or slot references cannot replace a valid legacy bundle', async () => {
  const db = makeD1();
  const first = await writeDelivery(db, 'a', { doc: bundle });
  assert.equal(first.status, 200);
  assert.deepEqual(deliveryIssues({ ...bundle, plans: [plan, { ...plan, id: 'other' }] }), []);
  const withSlots = sessions => ({ ...bundle, plans: [{ ...plan, sessions }] });
  for (const doc of [
    { ...bundle, plans: [plan, plan] }, withSlots([slot, slot]), withSlots([{ templateId: 't' }]),
    { ...bundle, templates: [...bundle.templates, ...bundle.templates] },
    { ...bundle, exercises: [...bundle.exercises, ...bundle.exercises] },
  ]) {
    assert.equal((await writeDelivery(db, 'a', { doc })).status, 400);
  }
  assert.deepEqual(await readDelivery(db, 'a'), { doc: bundle, updated_at: first.updated_at, received_at: null });
});

test('a replaced prescription becomes available without moving the earlier record or applying a stale preview', () => {
  const input = { plans: [plan], planId: plan.id, sessions: [], schedule: {}, start: '2026-12-12' };
  const changes = suggestPlanDates(input);
  const replacement = { ...plan, sessions: [{ ...slot, templateId: 'replacement' }] };
  const next = { ...input, plans: [replacement] };
  assert.equal(applyPlanDates(next, { planId: plan.id, changes }), null);
  const rows = clientSchedule({ ...next, sessions: [result] });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].record, undefined);
  assert.equal(rows[1].record, result);
  assert.equal(rows[1].date, result.date);
  const legacy = { ...result, templateId: null };
  assert.equal(clientSchedule({ ...input, sessions: [legacy] })[0].record, legacy);
});

test('repeated result snapshots keep one current message without moving records between owners', () => {
  const older = { ...result, endedAt: 11, coachMessage: 'Old message' };
  const unassigned = { ...result, id: 'private', planSessionId: 'other' };
  const shared = assignedTrainingShare({ sessions: [older, result, older, unassigned] }, bundle);
  assert.deepEqual(shared.sessions.map(s => s.coachMessage), ['For coach']);
  assert.doesNotMatch(JSON.stringify(shared), /Private text|Old message/);
  const mine = { ...result, who: '' };
  let history = mergeFulfilment([mine], shared, 'client-a');
  history = mergeFulfilment(history, shared, 'client-b');
  history = mergeFulfilment(history, { sessions: [older] }, 'client-a');
  assert.deepEqual(history.map(s => s.who), ['', 'client-a', 'client-b']);
  assert.equal(history[0], mine);
  assert.equal(history[1].coachMessage, 'For coach');
});
