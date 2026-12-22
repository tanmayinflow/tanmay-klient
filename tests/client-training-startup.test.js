import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import React from 'react';
import ts from 'typescript';
import * as defaults from '../src/trenink-data.js';

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

test('only Training loads the public defaults, shares the request and retries a failed import', async () => {
  assert.match(app, /case "trenink": return <TrainingEntry \/>/);
  assert.doesNotMatch(app, /^import .*from ['"]\.\/(?:data\/|library\/\w+-art|generated\/movementAtlas|training\/libraryReview|trenink-data)/m);
  const source = app.slice(app.indexOf('let LANDING_AUDIT_CONTEXT'), app.indexOf('const tvOf ='));
  const resolve = () => {};
  let calls = 0, received;
  const scope = vm.createContext({
    TEX_META: {}, TEX_ALL_ORIGINAL: [{id:'original'}],
    TEX_ALL: [{id:'original'}], TEX_SEED_V2: [], visualProfile: null,
    makeVisualProfile(rows, review) {
      assert.equal(rows[0].id, 'original');
      assert.equal(review, defaults.reviewLibraryCollection);
      return row => row;
    },
    TV: {
      seedCompleteExerciseLibrary(role, collection, additions, options) {
        assert.equal(role, 'client');
        assert.equal(options.hipAuditContext.role, 'client');
        return collection;
      },
      makeResolver(...args) { received = args; return resolve; }},
    fetchModule() {
      calls++;
      return calls === 1 ? Promise.reject(new Error('offline')) : Promise.resolve(defaults);
    },
  });
  const code = ts.transpileModule(source.replace('import("./trenink-data.js")', 'fetchModule()'),
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInContext(code, scope);
  assert.equal(calls, 0);
  const first = scope.loadTrainingData();
  assert.equal(scope.loadTrainingData(), first);
  await assert.rejects(first, /offline/);
  assert.equal(received, undefined);
  await scope.loadTrainingData();
  await scope.loadTrainingData();
  assert.equal(calls, 2);
  assert.equal(typeof scope.visualProfile, 'function');
  assert.equal(vm.runInContext('tvRec', scope), resolve);
  for (const [name, value] of Object.entries(defaults)) {
    assert.equal(vm.runInContext(name, scope), value, name);
    if (name.endsWith('_AUDIT_CONTEXT')) assert.equal(value.role, 'client');
  }
  assert.deepEqual([...received[1]], ['original']);
  const order = ['LOCOMOTION','LOWER_LEG','HIP','SHOULDER','ELBOW_HAND','POSITION_HOLD','BREATHING','THROW','COMPLEX_TASK','LANDING'];
  assert.equal(received.length, order.length + 2);
  order.forEach((name, i) => assert.equal(received[i + 2], defaults[name + '_AUDIT_CONTEXT']));
});

test('a late import cannot mount Training after leaving the room, and a failed load keeps retry available', async () => {
  const source = app.slice(app.indexOf('function TrainingEntry()'), app.indexOf('function PageTrenink()'));
  const code = ts.transpileModule(source, {compilerOptions: {jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022}}).outputText;
  let status, effect, request = Promise.withResolvers();
  const scope = vm.createContext({
    React: {...React, useEffect(fn) { effect = fn; }},
    useState(initial) { status ??= initial; return [status, value => { status = value; }]; },
    useT: () => ({t:{}}), L: cs => cs, FONT_BODY: '', tmButton: () => ({}), tvRec: null,
    loadTrainingData: () => request.promise, PageTrenink() {},
  });
  vm.runInContext(code, scope);
  assert.equal(scope.TrainingEntry().props.children.props.role, 'status');
  const leave = effect();
  leave();
  request.resolve();
  await request.promise;
  assert.equal(status, 'loading');
  request = Promise.withResolvers();
  effect();
  request.reject(new Error('offline'));
  await assert.rejects(request.promise);
  const [alert, retry] = scope.TrainingEntry().props.children.props.children;
  assert.equal(alert.props.role, 'alert');
  retry.props.onClick();
  assert.equal(status, 'loading');
  request = Promise.withResolvers();
  scope.TrainingEntry();
  effect();
  request.resolve();
  await request.promise;
  assert.equal(scope.TrainingEntry().type, scope.PageTrenink);
});
