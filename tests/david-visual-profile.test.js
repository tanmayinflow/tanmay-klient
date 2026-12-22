import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadCompleteLibrary, loadEngine } from '../scripts/lib/exercise-library.mjs';
import { makeVisualProfile } from '../src/training/visualProfile.js';
import { reviewLibraryCollection } from '../src/training/libraryReview.js';
import { EXERCISE_MOTION } from '../src/shared/product/exerciseMotion.js';
import { HIP_AUDIT_CONTEXT } from '../src/data/hipAuditContext.js';
import { ELBOW_HAND_AUDIT_CONTEXT } from '../src/data/elbowHandAuditContext.js';
import { SHOULDER_AUDIT_CONTEXT } from '../src/data/shoulderAuditContext.js';
import { LOWER_LEG_AUDIT_CONTEXT } from '../src/data/lowerLegAuditContext.js';
import { POSITION_HOLD_AUDIT_CONTEXT } from '../src/data/positionHoldAuditContext.js';
import * as TV from '../src/training/index.js';

const defaults = loadCompleteLibrary().rows.map(({ seed: _seed, ...ex }) => ex);
const reviewed = reviewLibraryCollection({tEx: defaults}).tEx;
const visualProfile = makeVisualProfile(defaults, reviewLibraryCollection);
const persisted = JSON.parse(JSON.stringify(reviewed));
const get = id => persisted.find(ex => ex.id === id);
const meta = loadEngine().TEX_META;

test('exact reviewed default cards retain their original visual profile after reload', () => {
  const snapshot = JSON.stringify(persisted);
  for (const [i, row] of persisted.entries()) {
    assert.deepEqual(visualProfile(row), defaults[i], row.id);
  }
  assert.equal(JSON.stringify(persisted), snapshot);
  assert.notDeepEqual(get('dbcurl').exe, visualProfile(get('dbcurl')).exe);
  assert.ok(TV.stepArtworkFor(visualProfile(get('st26_db_pair'))));
  assert.equal(TV.lowerLegArtworkFor(visualProfile(get('vi_calf')), meta.vi_calf, LOWER_LEG_AUDIT_CONTEXT)?.suppress, true);
  assert.equal(TV.positionHoldArtworkFor(visualProfile(get('kr_mob_062')), meta.kr_mob_062, POSITION_HOLD_AUDIT_CONTEXT)?.suppress, true);
});

test('each explicitly blocked current clip stays blocked on the default card', () => {
  const blocked = new Set();
  for (const [entries, allowed, context] of [
    [TV.HIP_AUDIT_ENTRIES, TV.hipMotionAllowed, HIP_AUDIT_CONTEXT],
    [TV.SHOULDER_AUDIT_ENTRIES, TV.shoulderMotionAllowed, SHOULDER_AUDIT_CONTEXT],
    [TV.ELBOW_HAND_AUDIT_ENTRIES, TV.elbowHandMotionAllowed, ELBOW_HAND_AUDIT_CONTEXT],
  ]) {
    for (const [id, entry] of Object.entries(entries)) {
      const motion = EXERCISE_MOTION[id];
      if (!motion || !entry.policy?.blockedMotionSources?.includes(motion.src)) continue;
      const ex = visualProfile(get(id));
      assert.equal(allowed(ex, meta[id], context, motion), false, id);
      blocked.add(id);
    }
  }
  assert.equal(blocked.size, 76);
  const extra = 'mbd_hamstring_extensions';
  assert.ok(EXERCISE_MOTION[extra] && !blocked.has(extra));
  assert.equal(TV.lowerLegPolicyFor(visualProfile(get(extra)), meta[extra], LOWER_LEG_AUDIT_CONTEXT)?.allowMotion, false);
});

test('visual matching cannot normalize an edited, incomplete, or custom card', () => {
  const saved = get('dbcurl');
  const changed = [
    null, undefined, {id: saved.id}, {...saved, custom:true}, {...saved, source:'mine'},
    {...saved, eq:['telo']}, {...saved, variant:'different'}, {...saved, displayEn:'new'},
    {...saved, exe:[saved.exe[0], 'new']}, {...saved, pos:['new', saved.pos[1]]},
    {...saved, taxonomy:{...saved.taxonomy, extra:true}}, {...saved, att:[{type:'image/png'}]},
  ];
  for (const row of changed) assert.equal(visualProfile(row), row);
  const own = structuredClone(saved);
  assert.notEqual(visualProfile(own), own);
  own.exe[0] = 'changed in place';
  assert.equal(visualProfile(own), own);
  const update = [{...saved, eq:['changed']}];
  const check = makeVisualProfile([saved], () => ({tEx:update}));
  assert.equal(check(update[0]), update[0]);
});

test('both local detail and workout use the visual profile rather than changing the exercise record', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /visualProfile = makeVisualProfile\(/);
  assert.match(app, /function TExArt\([^]*?const ex = visualProfile\(source\)/);
  assert.match(app, /function tmVisualMotionAllowed\(source\)\s*\{\s*const ex = visualProfile\(source\)/);
  assert.ok(app.includes('tmVisualMotionAllowed(ex)'));
  assert.ok(app.includes('tmVisualMotionAllowed(exercise)'));
});
