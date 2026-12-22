import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import React from 'react';
import ts from 'typescript';
import { LUNGE_ART } from "../src/training/lungeArt.js";
import { EXPANSION_ART } from "../src/training/expansionArt.js";
import { STEP_ART } from "../src/training/stepArt.js";
import { AUDIT_BATCH_ART } from "../src/training/catalogAuditBatchArt.js";
import { BALANCE_AUDIT_ENTRIES } from "../src/training/catalogBalanceAuditData.js";
import { BREATHING_AUDIT_ENTRIES } from "../src/training/catalogBreathingAuditData.js";
import { CARRY_AUDIT_ART } from "../src/training/catalogCarryAuditArt.js";
import { COMPLEX_TASK_AUDIT_ENTRIES } from "../src/training/catalogComplexTaskAuditData.js";
import { ELBOW_HAND_AUDIT_ENTRIES } from "../src/training/catalogElbowHandAuditData.js";
import { HIP_AUDIT_ENTRIES } from "../src/training/catalogHipAuditData.js";
import { LANDING_AUDIT_ENTRIES } from "../src/training/catalogLandingAuditData.js";
import { LOCOMOTION_AUDIT_ENTRIES } from "../src/training/catalogLocomotionAuditData.js";
import { LOWER_LEG_AUDIT_ENTRIES } from "../src/training/catalogLowerLegAuditData.js";
import { MOVEMENT_AUDIT_ENTRIES } from "../src/training/catalogMovementAuditData.js";
import { POSITION_HOLD_AUDIT_ENTRIES } from "../src/training/catalogPositionHoldAuditData.js";
import { SHOULDER_AUDIT_ENTRIES } from "../src/training/catalogShoulderAuditData.js";
import { THROW_AUDIT_ENTRIES } from "../src/training/catalogThrowAuditData.js";
import { TRUNK_AUDIT_ENTRIES } from "../src/training/catalogTrunkAuditData.js";
import { VERTICAL_AUDIT_ART } from "../src/training/catalogVerticalAuditArt.js";
import * as trainingData from '../src/trenink-data.js';
import * as TV from '../src/training/index.js';
import { loadCompleteLibrary, loadEngine } from '../scripts/lib/exercise-library.mjs';
import { makeVisualProfile } from '../src/training/visualProfile.js';
import { DAVID_ART, davidFor, davidSources } from '../src/shared/ui/davidArt.js';

const { UNIFIED_ART, SUPPLEMENT_ART, CREATOR_ART, MOBILITY_ART, MOVEMENT_ATLAS,
  TRAINER_DAVID, reviewLibraryCollection } = trainingData;
const trainerArt = entry => davidFor(entry, TRAINER_DAVID);

test("reviewed visual sources stay bound to the exact variant across atlases", () => {
  // The actual winner can be a reviewed pose from a specialised audit.
  const pools = [
    UNIFIED_ART, LUNGE_ART, EXPANSION_ART,
    CREATOR_ART, SUPPLEMENT_ART, MOBILITY_ART, MOVEMENT_ATLAS,
    STEP_ART, AUDIT_BATCH_ART, BALANCE_AUDIT_ENTRIES,
    BREATHING_AUDIT_ENTRIES, CARRY_AUDIT_ART, COMPLEX_TASK_AUDIT_ENTRIES,
    ELBOW_HAND_AUDIT_ENTRIES, HIP_AUDIT_ENTRIES, LANDING_AUDIT_ENTRIES,
    LOCOMOTION_AUDIT_ENTRIES, LOWER_LEG_AUDIT_ENTRIES, MOVEMENT_AUDIT_ENTRIES,
    POSITION_HOLD_AUDIT_ENTRIES, SHOULDER_AUDIT_ENTRIES, THROW_AUDIT_ENTRIES,
    TRUNK_AUDIT_ENTRIES, VERTICAL_AUDIT_ART,
  ];
  for (const [id, art] of Object.entries(TRAINER_DAVID)) {
    const sources = pools.map(p => p[id]?.art || p[id]).filter(Boolean);
    const approved = sources.filter(e => e.unified && e.appId === id && e.atlasId === id && e.sourceSha256 === art.replaces && e.primary?.sourceSha256 === art.replaces && !e.custom && !e.suppress);
    assert.ok(approved.length, id);
    for (const e of sources) {
      assert.equal(trainerArt(e), approved.includes(e) ? art : null, id);
      for (const patch of [{custom:true}, {suppress:true}, {unified:false}, {appId:"constructor"}, {atlasId:"different"}, {primary:null}, {primary:{sourceSha256:"changed"}}, {sourceSha256:"changed"}])
        assert.equal(trainerArt({...e, ...patch}), null, id);
    }
  }
  assert.equal(trainerArt(UNIFIED_ART.crow), null);
  assert.equal(trainerArt(BALANCE_AUDIT_ENTRIES.crow.art), TRAINER_DAVID.crow);
  assert.equal(trainerArt(UNIFIED_ART.an_splitsquat), null);
  assert.equal(trainerArt(LUNGE_ART.an_splitsquat), TRAINER_DAVID.an_splitsquat);
});

// Use the actual card component with a frozen built-in atlas entry returned for
// both IDs. An uploaded photo wins even before the atlas is queried.
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const body = app.match(/^function TExArt\([\s\S]+?^\}/m)[0];
const code = ts.transpileModule(body, { compilerOptions: {
  jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022,
} }).outputText;
const defaults = Object.fromEntries([...body.matchAll(/\b[A-Z_]+_AUDIT_CONTEXT\b/g)].map(([key]) => [key, {}]));
const original = Object.freeze({ ...UNIFIED_ART.pushup });
const TExArt = vm.runInNewContext(code + '\nTExArt', {
  ...defaults, TRAINER_DAVID, React, useT: () => ({ t: { mode: 'light' } }), visualProfile: ex => ex,
  TV: new Proxy({}, { get: () => () => null }), tMetaOf: () => null, tExName: ex => ex.id,
  CustomExercisePhoto: 'photo', ExerciseAtlasImage: 'atlas', TM_ATLAS_DETAIL_PX: 128,
  isUnverifiedIllustration: () => false, tmAtlas: ex => {
    assert(!ex.att?.some(a => (a.mime || a.type || '').startsWith('image/')), 'photo must win');
    return ['pushup','alias'].includes(ex.id) ? original : null;
  },
});

test('custom cards sharing a built-in ID keep their own photo, or the pre-David fallback', () => {
  for (const att of [[{ type: 'image/png' }], [{ mime: 'image/jpeg' }]]) {
    const ex = { id: 'pushup', custom: true, att };
    const photo = TExArt({ ex });
    assert.equal(photo.type, 'photo');
    assert.equal(photo.props.ex, ex);
  }
  for (const att of [undefined, [], [{ type: 'text/plain' }]]) {
    const card = TExArt({ ex: { id: 'pushup', custom: true, att } });
    assert.equal(card.type, 'atlas');
    assert.equal(card.props.entry.primary, original.primary);
    assert.equal(trainerArt(card.props.entry), null);
  }
  assert.equal(TExArt({ ex: { id: 'private', custom: true } }).props.entry, null);
  const standard = TExArt({ ex: { id: 'pushup' } });
  assert.equal(standard.props.entry, original);
  assert.equal(standard.props.davidRegistry, TRAINER_DAVID);
  assert.ok(trainerArt(original));
  const alias = TExArt({ ex: {id: 'alias'} });
  assert.equal(davidFor(alias.props.entry, alias.props.davidRegistry), null);
});

const catalogue = loadCompleteLibrary().rows.map(({seed: _seed, ...row}) => row);
const reviewed = reviewLibraryCollection({tEx: catalogue}).tEx;
const visualProfile = makeVisualProfile(catalogue, reviewLibraryCollection, reviewed);
const TEX_META = loadEngine().TEX_META;
function cardRenderer(language = 'cs', registry = TRAINER_DAVID) {
  const selectors = ['tMetaOf', 'tmAtlas'].map(name =>
    app.match(new RegExp('^const ' + name + ' = .+$', 'm'))[0]);
  return vm.runInNewContext([...selectors, code, 'TExArt'].join('\n'), {
    ...trainingData, TRAINER_DAVID: registry, React, TV, TEX_META, visualProfile, davidFor,
    useT: () => ({t: {mode: 'light'}}), tExName: ex => ex.id,
    ExerciseAtlasImage: 'atlas', UnverifiedExerciseImage: 'unverified', DavidExerciseImage: 'david',
    CustomExercisePhoto: 'photo', TM_ATLAS_DETAIL_PX: 128,
    L: (cz, en) => language === 'cs' ? cz : en, TL: pair => pair[language === 'cs' ? 0 : 1],
  });
}

// Resolve the same atlas in the same order as the trainer. A reviewed source
// existing in any pool is insufficient if an earlier audit wins the card.
test('each saved exercise renders its own release or keeps the exact previous fallback', () => {
  const render = cardRenderer();
  const image = readFileSync(new URL('../src/shared/ui/ExerciseAtlasImage.jsx', import.meta.url), 'utf8');
  const view = image.match(/^export function ExerciseAtlasImage\([^]*?^\}/m)[0].slice('export '.length);
  const viewCode = ts.transpileModule(view, {compilerOptions: {
    jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022,
  }}).outputText;
  const renderAtlas = vm.runInNewContext(viewCode + '\nExerciseAtlasImage', {
    React, davidFor, useState: initial => [initial, () => {}],
    UnifiedExerciseImage: 'original', UnverifiedExerciseImage: 'unverified',
    DavidExerciseImage: 'david', EmptyExerciseImage: 'empty',
  });
  assert.deepEqual(Object.keys(DAVID_ART), ['drep','pullup','abwheel','an_splitsquat']);
  assert.equal(renderAtlas({entry: UNIFIED_ART.drep}).props.art, DAVID_ART.drep);
  assert.equal(renderAtlas({entry: UNIFIED_ART.pushup}).type, 'original');
  const seen = new Set();
  for (const ex of JSON.parse(JSON.stringify(reviewed))) {
    const {id} = ex;
    const card = render({ex, size: 50});
    const frame = card.type === 'atlas' ? renderAtlas(card.props) : card;
    const entry = card.type === 'david' ? card.props.fallback.props.entry : card.props.entry;
    if (trainingData.isUnverifiedIllustration(ex) && !entry?.verifiedReplacement) {
      assert.equal(frame.type, 'unverified', id);
    }
    if (!Object.hasOwn(TRAINER_DAVID, id)) {
      assert.notEqual(frame.type, 'david', id);
      continue;
    }
    assert.equal(frame.type, 'david', id);
    assert.equal(frame.props.art, TRAINER_DAVID[id], id);
    assert.equal(frame.props.fallback.props.entry, entry, id);
    assert.equal(entry.appId, id);
    assert.equal(entry.atlasId, id);
    assert.equal(entry.sourceSha256, TRAINER_DAVID[id].replaces, id);
    assert.equal(entry.primary.sourceSha256, TRAINER_DAVID[id].replaces, id);
    seen.add(id);
  }
  assert.deepEqual(seen, new Set(Object.keys(TRAINER_DAVID)));
});

test('only the two audited examples receive bilingual captions and descriptive image labels', () => {
  assert.match(app, /<TMuscleMap [^\n]*illustration=\{<TExArt ex=\{ex\} fluid showVariant /);
  const examples = [
    ['elbowlever', POSITION_HOLD_AUDIT_ENTRIES.elbowlever.art, /prsty k hlavě.*zápěstí/u, /fingers point toward the head.*wrists/],
    ['vi_scap', SHOULDER_AUDIT_ENTRIES.vi_scap.art, /Příklad.*lehké gumy.*stoji.*hrudníku/u, /example.*standing.*light band.*upper chest/],
  ];
  for (const language of ['cs', 'en']) {
    const render = cardRenderer(language);
    for (const [id, approved, cz, en] of examples) {
      const ex = structuredClone(reviewed.find(row => row.id === id));
      const before = structuredClone(ex);
      const detail = render({ex, fluid: true, showVariant: true});
      assert.equal(detail.type, 'figure', id);
      const [image, caption] = detail.props.children;
      assert.equal(image.type, 'david');
      assert.equal(image.props.art, TRAINER_DAVID[id]);
      assert.equal(caption.type, 'figcaption');
      assert.match(caption.props.children, language === 'cs' ? cz : en);
      assert.equal(image.props.alt, id + '. ' + caption.props.children);
      assert.equal(image.props.fallback.props.entry, approved);
      assert.equal(image.props.fallback.props.alt, id);
      assert.equal(image.props.fallback.props.davidRegistry, null);
      for (const view of [{size: 50}, {size: 50, showVariant: true}, {fluid: true}]) {
        const thumb = render({ex, ...view});
        assert.equal(thumb.type, 'david');
        assert.equal(thumb.props.alt, image.props.alt);
      }
      for (const patch of [{custom: true}, {pos: ['x', 'y']}, {eq: ['other']}, {exe: ['x', 'y']}]) {
        const changed = render({ex: {...ex, ...patch}, fluid: true, showVariant: true});
        assert.equal(changed.type, 'atlas', id);
        assert.equal(changed.props.davidRegistry, null, id);
        assert.equal(changed.props.alt, id);
      }
      assert.equal(render({ex: {...ex, custom: true, att: [{type: 'image/png'}]}}).type, 'photo');
      const stale = cardRenderer(language, {[id]: {...TRAINER_DAVID[id], replaces: 'new-audit'}});
      assert.equal(stale({ex, fluid: true, showVariant: true}).type, 'atlas');
      assert.deepEqual(ex, before);
    }
    assert.equal(render({ex: reviewed.find(row => row.id === 'pushup'), fluid: true, showVariant: true}).type, 'atlas');
  }
});

test('each client pose has its own local 256 and 960 alpha masks', () => {
  const v4 = new Set([
    'elbowlever', 'maltese', 'vi_scap', 'an_cgbench', 'ex26_trx_rollout', 'ex26_trx_onearm_press',
    'jg_urdhva_dhanurasana',
  ]);
  for (const id of v4) assert.ok(Object.hasOwn(TRAINER_DAVID, id), id);
  const paths = new Set();
  for (const [id, art] of Object.entries(TRAINER_DAVID)) {
    const neutral = 'pose-' + createHash('sha256').update(id).digest('hex').slice(0, 16);
    const name = art.base.split('/').at(-1);
    assert.ok(name === neutral || name === id, id);
    assert.equal(art.base, (v4.has(id) ? '/media/david/v4/' : '/media/david/v3/') + name);
    assert.match(art.replaces, /^[a-f0-9]{64}$/);
    for (const [size, fluid, expected] of [[50, false, 256], [120, true, 960]]) {
      for (const [layer, src] of Object.entries(davidSources(art, size, fluid))) {
        assert.equal(src, art.base + '-' + layer + '-' + expected + '.webp');
        assert.ok(!paths.has(src), src);
        paths.add(src);
        const bytes = readFileSync(new URL('../public' + src, import.meta.url));
        assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', src);
        assert.equal(bytes.toString('ascii', 8, 16), 'WEBPVP8L', src);
        const header = bytes.readUInt32LE(21);
        assert.equal((header & 16383) + 1, expected, src);
        assert.equal(((header >>> 14) & 16383) + 1, expected, src);
        assert.equal((header >>> 28) & 1, 1, src);
      }
    }
  }
  assert.equal(paths.size, Object.keys(TRAINER_DAVID).length * 4);
});
