import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import React from 'react';
import ts from 'typescript';
import { PLAN_QUESTION_LIMIT, planAnswers, planQuestion } from '../src/shared/product/planAnswers.js';

const source = readFileSync(new URL('../src/planResponses.jsx', import.meta.url), 'utf8');
const code = ts.transpileModule(source.slice(source.indexOf('const endpoint')).replace('export function', 'function'),
  { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } }).outputText;
const tick = () => new Promise(resolve => setImmediate(resolve));
const target = { planId: 'p1', revision: 15, expectedUpdatedAt: null };
const body = answers => Response.json({ ok: true, revision: 15, answers });
const question = { planId: 'p1', kind: 'question', message: 'What time?', updatedAt: 12 };
const elements = el => Array.isArray(el) ? el.flatMap(elements) : el?.props ? [el, ...elements(el.props.children)] : [];
const text = el => Array.isArray(el) ? el.map(text).join('') : typeof el === 'string' ? el :
  el?.props ? text(el.props.children) : '';

function mounted(request, override = {}) {
  const values = [[], []];
  let cursor, component, previous, dispose, changed;
  const page = new EventTarget();
  const doc = new EventTarget();
  const scope = vm.createContext({
    React, window: page, document: doc, AbortController, setTimeout, clearTimeout, Event, FONT_BODY: '', L: (_cz, en) => en,
    PLAN_QUESTION_LIMIT, planAnswers, planQuestion,
    useState(initial) {
      const row = values[component], i = cursor++;
      if (!(i in row)) row[i] = initial;
      return [row[i], next => { row[i] = next; }];
    },
    useRef(initial) { return values[component][cursor++] ||= { current: initial }; },
    useCallback(fn, deps) {
      const i = cursor++, old = values[component][i];
      if (old && old.deps.every((value, j) => value === deps[j])) return old.fn;
      values[component][i] = { fn, deps };
      return fn;
    },
    useEffect(effect, deps) {
      if (previous?.every((v, i) => v === deps[i])) return;
      previous = deps;
      dispose?.();
      dispose = effect();
    },
  });
  vm.runInContext(code, scope);
  let owner = 'first';
  const base = {
    owner, revision: 15, request, storedOwner: () => owner, t: {},
    account: { isCurrent: key => key === owner, subscribe: fn => { changed = fn; return () => {}; } },
    children: render => render({ id: 'p1', en: 'Practice', privateNote: 'PRIVATE' }),
  };
  const show = patch => scope.ClientPlanResponses({ ...base, ...override, ...patch });
  const app = show();
  const render = () => {
    cursor = component = 0;
    const container = app.type(app.props);
    const child = elements(container).find(el => el.type === scope.PlanAnswer);
    cursor = 0; component = 1;
    return [container, child ? child.type(child.props) : null];
  };
  const find = (type, label) => elements(render()).find(el => el.type === type && (!label || text(el) === label));
  const click = label => find('button', label).props.onClick();
  const write = value => find('textarea').props.onChange({ target: { value } });
  return { render, click, write, find, show, unmount: () => dispose?.(), switch: () => { owner = 'second'; changed?.(); } };
}

test('the client sends only an explicit question with its own assignment and never duplicates a double tap', async () => {
  const calls = [], gate = Promise.withResolvers();
  const h = mounted(async (path, opts) => {
    calls.push({ path, opts });
    return opts.method === 'PUT' ? gate.promise : body([]);
  });
  h.render(); await tick();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/api/plan/acknowledgements');
  assert.equal(calls[0].opts.cache, 'no-store');
  assert.ok(h.find('button', 'I understand the plan'));
  h.click('I have a question');
  assert.equal(h.find('textarea').props.value, '');
  assert.equal(h.find('button', 'Send to coach').props.disabled, true);
  h.write(' What time? ');
  const send = h.find('button', 'Send to coach').props.onClick;
  const pending = send();
  await send();
  assert.equal(calls.length, 2);
  assert.deepEqual(JSON.parse(calls[1].opts.body), { ...target, kind: 'question', message: question.message });
  gate.resolve(body([question]));
  await pending;
  assert.match(text(h.render()), /Your question for your coach/);
  assert.doesNotMatch(text(h.render()), /PRIVATE/);
  h.unmount();
});

test('confirmation is separate from sharing, clears only the previous question and waits for verified status', async () => {
  let payload;
  const h = mounted(async (_, opts) => {
    if (!opts.method) return body([question]);
    payload = JSON.parse(opts.body);
    return body([{ ...question, kind: 'understood', message: '', updatedAt: 20 }]);
  });
  h.render(); await tick();
  assert.equal(payload, undefined);
  await h.click('Replace question with confirmation');
  assert.deepEqual(payload, { ...target, kind: 'understood', message: '', expectedUpdatedAt: question.updatedAt });
  assert.match(text(h.render()), /can see that you understand/);
  assert.doesNotMatch(text(h.render()), /What time/);
  h.unmount();
});

test('another device changes an answer: keep the draft, require a fresh review before retrying', async () => {
  let reads = 0;
  const h = mounted(async (_, opts) => opts.method === 'PUT'
    ? Response.json({ ok: false }, { status: 409 }) : body(++reads === 1 ? [] : [question]));
  h.render(); await tick();
  h.click('I have a question');
  h.write('Keep me');
  await h.click('Send to coach');
  assert.match(text(h.render()), /plan or response changed/);
  assert.equal(h.find('button', 'Send to coach').props.disabled, true);
  h.click('Refresh status');
  await tick();
  assert.equal(h.find('textarea').props.value, 'Keep me');
  assert.equal(h.find('button', 'Send to coach').props.disabled, true);
  h.click('Keep my draft');
  assert.equal(h.find('button', 'Send to coach').props.disabled, false);
  h.unmount();
});

test('a late read from a previous client never shows their question, and switching versions resets the editor', async () => {
  const gate = Promise.withResolvers();
  const h = mounted(() => gate.promise);
  assert.notEqual(h.show().key, h.show({ owner: 'second' }).key);
  assert.notEqual(h.show().key, h.show({ revision: 16 }).key);
  h.render(); h.switch();
  gate.resolve(body([question]));
  await tick();
  assert.doesNotMatch(text(h.render()), /What time/);
  assert.equal(h.find('button', 'I understand the plan'), undefined);
  h.unmount();
});

test('a missing acknowledgement or stale response never appears to have succeeded', async () => {
  const h = mounted(async () => body([]));
  h.render(); await tick();
  await h.click('I understand the plan');
  assert.match(text(h.render()), /Could not verify/);
  assert.doesNotMatch(text(h.render()), /can see that you understand/);
  h.unmount();
});
