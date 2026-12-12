import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fitCoachShare } from '../src/coachShareBudget.js';
import { assignedTrainingShare } from '../src/training/coachShare.js';
import * as TV from '../src/training/index.js';
import { goalSummary, habitSummary, SHARE_WINDOW_DAYS, validateShareSnapshot } from '../src/shared/product/visibility.js';
import { stateTransportFetch } from '../src/shared/product/stateTransportClient.js';
import worker from '../worker/index.js';
import { makeEnv, req } from './helpers/env.js';

// Exercise the actual preview and both sync paths' shared projection with
// a fixed clock, so the timestamp is the same in preview and on the wire.
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const projection = app.slice(app.indexOf('const _sharePreview ='), app.indexOf(';', app.indexOf('const _shareOf =')) + 1);
const { _shareOf, _sharePreview } = vm.runInNewContext(projection + '\n({ _shareOf, _sharePreview })', {
  TV, fitCoachShare, assignedTrainingShare, goalSummary, habitSummary, SHARE_WINDOW_DAYS, validateShareSnapshot,
  Date: class extends Date { static now() { return 1760012111000; } },
  GOALS: [], HABIT_DEFAULTS: [], todayISO: () => '2026-12-01',
  resolvePracticeHabitLabels: defs => defs, clientHabitDefinitions: () => [{ slot: 'a', name: 'Walk' }],
});

function history() {
  const blocks = Array.from({ length: 6 }, (_, index) => ({
    id: 'block-' + index, exId: 'ex-' + index, measurementType: 'REPS_ONLY',
    sets: Array.from({ length: 4 }, (_, i) => ({
      id: 'set-' + i, planned: { reps: 8 }, actual: { reps: 8 }, completed: true, rir: 2, note: 'PRIVATE',
    })),
  }));
  const sessions = Array.from({ length: 40 }, (_, i) => ({
    state: 'done', id: 's-' + i, date: '2026-12-01', endedAt: 1760012111000 + i,
    planId: 'plan', planSessionId: 'slot-' + i, templateId: 'template',
    coachMessage: 'Message ' + i, note: 'PRIVATE', blocks,
  }));
  const delivered = {
    templates: [{ id: 'template', blocks }],
    plans: [{ id: 'plan', sessions: sessions.map(s => ({ id: s.planSessionId, templateId: s.templateId })) }],
  };
  sessions.push({ ...sessions[0], id: 'PRIVATE', planId: null });
  return {
    share: { training: true, habits: true, goals: true },
    userGoals: [{ name: 'Practice', status: 'active', note: 'PRIVATE' }],
    tv2: { sessions, delivered, sched: { plan: { 'slot-0': '2026-12-01', PRIVATE: '2026-12-02' } } },
  };
}

test('a long training history keeps recent complete results, habits, goals and schedule in the same preview and upload', async () => {
  const coll = history(), original = JSON.stringify(coll);
  const preview = _sharePreview(coll, {}), share = _shareOf(coll, {});
  assert.equal(preview.limited, true);
  assert.equal(preview.totalSessions, 40);
  assert.deepEqual(share, preview.snapshot);
  assert.equal(validateShareSnapshot(share).ok, true);
  assert.equal(share.habits.rows[0].name, 'Walk');
  assert.equal(share.goals[0].name, 'Practice');
  assert.deepEqual(share.training.sched, { plan: { 'slot-0': '2026-12-01' } });
  const sessions = share.training.sessions;
  assert.ok(sessions.length > 10 && sessions.length < 40);
  assert.equal(sessions[0].coachMessage, 'Message 39');
  assert.ok(sessions.every((s, i) => s.id === 's-' + (39 - i) && s.blocks.length === 6 && s.blocks.every(b => b.sets.length === 4)));
  assert.doesNotMatch(JSON.stringify(share), /PRIVATE|totalSessions|limited/);
  assert.equal(JSON.stringify(coll), original);

  const email = 'share@example.test', env = makeEnv();
  const fetcher = (path, init) => worker.fetch(req(path, { ...init, email }), env);
  assert.equal((await fetcher('/api/join', { method: 'POST', body: { word: env.INVITE_WORD } })).status, 200);
  await env.DB.prepare('INSERT INTO plans VALUES(?,?,1)').bind('share-example-test', JSON.stringify(coll.tv2.delivered)).run();
  const save = async baseVersion => {
    const body = JSON.stringify({ doc: { coll }, share: _shareOf(coll, {}), baseVersion });
    const response = await stateTransportFetch('/api/state', { method: 'PUT', body }, fetcher);
    assert.equal(response.status, 200);
    return JSON.parse((await env.DB.prepare('SELECT share FROM members WHERE user_id=?').bind('share-example-test').first()).share);
  };
  assert.deepEqual(await save(0), share);
  coll.share = { goals: true };
  coll.userGoals[0].name = 'journal';
  assert.deepEqual(await save(1), { goals: [{ name: 'journal', status: 'active' }] });
  coll.share = {};
  assert.equal(_sharePreview(coll, {}), null);
  assert.equal(await save(2), null);
});

test('the 100,000 character boundary includes JSON escaping and separators', () => {
  const first = { name: 'A "quoted" goal', status: 'active' };
  const second = { name: '', status: 'done' };
  const snapshot = { goals: [first, second] };
  second.name = 'x'.repeat(100000 - JSON.stringify(snapshot).length);
  assert.equal(validateShareSnapshot(snapshot).ok, true);
  assert.equal(fitCoachShare(snapshot).limited, false);
  second.name += 'x';
  assert.equal(validateShareSnapshot(snapshot).ok, false);
  assert.deepEqual(fitCoachShare(snapshot).snapshot, { goals: [first] });
});

test('a large UTF-8 share also respects the nested metadata budget, without splitting text or enabling another channel', () => {
  const rows = Array.from({ length: 90 }, (_, i) => ({ name: i + '話'.repeat(1000), status: 'active' }));
  assert.ok(JSON.stringify({ goals: rows }).length < 100000);
  const { snapshot, limited } = fitCoachShare({ goals: rows });
  assert.equal(limited, true);
  assert.deepEqual(Object.keys(snapshot), ['goals']);
  assert.ok(snapshot.goals.length > 0 && snapshot.goals.length < rows.length);
  assert.deepEqual(snapshot.goals, rows.slice(0, snapshot.goals.length));
  assert.ok(Buffer.byteLength(JSON.stringify(JSON.stringify(snapshot))) <= 198000);
});

test('small shares keep their original order and a single oversized message cannot erase other results', () => {
  const coll = history();
  coll.share = { training: true };
  coll.tv2.sessions.length = 2;
  const small = _sharePreview(coll, {});
  assert.equal(small.limited, false);
  assert.deepEqual(small.snapshot.training.sessions.map(s => s.id), ['s-0', 's-1']);
  coll.tv2.sessions[1].coachMessage = 'x'.repeat(100000);
  const large = _sharePreview(coll, {});
  assert.equal(large.limited, true);
  assert.deepEqual(large.snapshot.training.sessions, small.snapshot.training.sessions.slice(0, 1));
  assert.deepEqual(Object.keys(large.snapshot), ['training']);
});
