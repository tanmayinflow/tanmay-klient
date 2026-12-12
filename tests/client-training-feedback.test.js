import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { createClientSession } from '../src/clientSession.js';
import { feedbackForWorkouts, watchTrainingFeedback } from '../src/clientTrainingFeedback.js';
import { isCoachAssignedSession } from '../src/training/coachShare.js';
import * as TV from '../src/training/index.js';

const session = {
  id: 'log', planId: 'plan', planSessionId: 'slot', templateId: 'template', endedAt: 1760030000000,
  state: 'done', date: '2025-10-09', cz: 'Síla', en: 'Strength', blocks: [], note: 'Mine', coachMessage: 'Outgoing',
};
const reply = {
  sessionId: 'log', planId: 'plan', planSessionId: 'slot', templateId: 'template', endedAt: session.endedAt,
  message: 'A <reply>\nwith two lines', updatedAt: session.endedAt + 1,
};
const delivery = { plans: [{ id: 'plan', sessions: [{ id: 'slot', templateId: 'template' }] }], templates: [{ id: 'template' }] };
const index = (items, logs = [session], plan = delivery) => feedbackForWorkouts(items, logs, plan);
const owner = 'aaaaaaaaaaaaaaaa', other = 'bbbbbbbbbbbbbbbb';
const tick = () => new Promise(resolve => setImmediate(resolve));

test('only an unambiguous completed result in the current delivery can display a reply', () => {
  for (const key of ['sessionId', 'planId', 'planSessionId', 'templateId', 'endedAt']) {
    assert.equal(index([{ ...reply, [key]: key === 'endedAt' ? session.endedAt + 1 : 'other' }]).latest, null, key);
    assert.equal(index([{ ...reply, [key]: undefined }]).latest, null, key);
  }
  for (const change of [{ state: 'running' }, { templateId: 'different' }, { endedAt: 0 }, { endedAt: -1 }, { endedAt: 1.5 }]) {
    const log = { ...session, ...change };
    assert.equal(index([{ ...reply, endedAt: log.endedAt }], [log]).byId.size, 0);
  }
  assert.equal(index([reply], [session, session]).latest, null);
  assert.equal(index([reply], [session], null).latest, null);
  assert.equal(index([reply], [session], { ...delivery, templates: [] }).latest, null);
  const legacy = { ...session, templateId: null };
  assert.equal(index([reply], [legacy]).latest.session.id, session.id);
  assert.equal(index([{ ...reply, templateId: 'different' }], [legacy]).latest, null);
  assert.equal(index([null, { ...reply, message: ' ' }, { ...reply, updatedAt: 0 }]).latest, null);
});

test('the latest reply opens its own workout, independent of list order or workout date', () => {
  const earlier = { ...session, id: 'old', endedAt: session.endedAt - 1000 };
  const newer = { ...reply, sessionId: earlier.id, endedAt: earlier.endedAt, message: 'New', updatedAt: reply.updatedAt + 100 };
  const result = index([newer, reply, { ...newer, updatedAt: reply.updatedAt, message: 'Old' }], [session, earlier]);
  assert.equal(result.latest.session.id, 'old');
  assert.equal(result.byId.get('old').message, 'New');
  assert.equal(result.byId.get('log').message, reply.message);
});

async function room() {
  const calls = [], changes = [], page = new EventTarget(), doc = new EventTarget();
  let verified = owner, stored = owner;
  const account = createClientSession((url, init) => {
    if (url === '/api/me') return Response.json({ owner: verified, member: true });
    const deferred = Promise.withResolvers();
    calls.push({ url, init, ...deferred });
    return deferred.promise;
  });
  account.initializeWith(async () => {});
  await account.verify();
  const leave = watchTrainingFeedback({
    owner, account, page, doc, storedOwner: () => stored, request: account.request,
    publish: value => changes.push(value),
  });
  await tick();
  return {
    page, doc, calls, changes, leave,
    change: () => { verified = other; return account.verify(); },
    replaceStorage: () => { stored = other; },
  };
}
const ok = () => Response.json({ ok: true, feedback: [reply] });

test('the verified request is owner-pinned, hidden rooms clear messages and late results cannot outlive navigation', async () => {
  const { page, doc, calls, changes, leave } = await room();
  assert.equal(calls[0].url, '/api/training-feedback');
  assert.equal(calls[0].init.headers.get('X-Tanmay-Owner'), owner);
  assert.equal(calls[0].init.cache, 'no-store');
  calls[0].resolve(ok()); await tick();
  assert.deepEqual(changes.at(-1), { feedback: [reply] });
  doc.visibilityState = 'hidden'; doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(changes.at(-1), null);
  doc.visibilityState = 'visible'; doc.dispatchEvent(new Event('visibilitychange')); await tick();
  page.dispatchEvent(new Event('online')); await tick();
  assert.ok(calls[1].init.signal.aborted);
  calls[2].resolve(Response.json({ ok: true, feedback: [] })); await tick();
  calls[1].resolve(ok()); await tick();
  assert.deepEqual(changes.at(-1), { feedback: [] });
  page.dispatchEvent(new Event('tm-plan-refresh')); await tick();
  leave();
  assert.ok(calls[3].init.signal.aborted);
  const before = changes.length;
  calls[3].resolve(ok()); page.dispatchEvent(new Event('online')); await tick();
  assert.equal(changes.length, before);
  assert.equal(calls.length, 4);
});

test('a session or local owner change during response parsing cannot display the previous account’s message', async () => {
  for (const change of ['change', 'replaceStorage']) {
    const view = await room();
    const json = Promise.withResolvers();
    view.calls[0].resolve({ ok: true, json: () => json.promise }); await tick();
    await view[change]();
    json.resolve({ ok: true, feedback: [reply] }); await tick();
    assert.equal(view.changes.at(-1), null);
    view.leave();
  }
});

test('a failed or malformed refresh clears stale messages and can recover online', async () => {
  const { page, calls, changes, leave } = await room();
  for (const value of [Response.json({}, { status: 503 }), Response.json({ ok: true, feedback: {} }), new Error('offline')]) {
    const call = calls.at(-1);
    if (value instanceof Error) call.reject(value);
    else call.resolve(value);
    await tick();
    assert.deepEqual(changes.at(-1), { error: true });
    page.dispatchEvent(new Event('online')); await tick();
  }
  calls.at(-1).resolve(ok()); await tick();
  assert.deepEqual(changes.at(-1), { feedback: [reply] });
  leave();
});

test('the history and summary render escaped replies apart from the private note and outgoing message', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const parts = [
    app.slice(app.indexOf('function ClientCoachReply('), app.indexOf('function ClientTrainingNext(')),
    app.slice(app.indexOf('function TvClientHistory('), app.indexOf('function TrainingEntry(')),
  ];
  const code = ts.transpileModule(parts.join('\n'), { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } }).outputText;
  const store = { coll: { share: { training: true } }, tvSessionOf: () => session, tvSessions: () => [session], tvDelivered: () => delivery };
  const before = JSON.stringify(session);
  const scope = vm.createContext({
    React, ...React, TV, isCoachAssignedSession, document: {}, createPortal: content => content,
    useStore: () => store, useT: () => ({ t: {} }), useTrainingRunnerEscape() {}, tmEscVrstva() {}, TEffort: () => null,
    hexA: () => '', tvCz: () => false, L: (_cs, en) => en, FONT_BODY: '', FONT_TAG: '', FONT_DISPLAY: '',
    tvQuiet: () => ({}), tmPocet: () => '', todayISO: () => session.date, shiftISO: () => session.date,
  });
  vm.runInContext(code, scope);
  const summary = renderToStaticMarkup(React.createElement(scope.TvClientRunner, { sessionId: session.id, reply }));
  const history = renderToStaticMarkup(React.createElement(scope.TvClientHistory, { replies: index([reply]).byId }));
  for (const html of [summary, history]) {
    assert.match(html, /Message from your coach/);
    assert.match(html, /A &lt;reply&gt;/);
  }
  assert.ok(summary.indexOf('Message from your coach') < summary.indexOf('Back to sets'));
  assert.match(summary, /Mine<\/textarea>/);
  assert.match(summary, /Outgoing<\/textarea>/);
  assert.doesNotMatch(history, /Outgoing|Mine/);
  assert.equal(JSON.stringify(session), before);
});
