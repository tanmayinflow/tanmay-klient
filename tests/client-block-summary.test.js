import test from 'node:test';
import assert from 'node:assert/strict';
import { clientBlockSummary as summary } from '../src/clientBlockSummary.js';
const block = (...reps) => ({ measurementType: 'REPS_ONLY', restSec: 90, sets: reps.map(targetReps => ({ planned: { targetReps } })) });

test('plan shows changing targets in order and condenses identical prescriptions only', () => {
  assert.equal(summary(block(8, 6, 4)), '3 série · 8 opak. / 6 opak. / 4 opak. · pauza 90 s');
  assert.equal(summary(block(8, 6, 8), false), '3 sets · 8 reps / 6 reps / 8 reps · rest 90 s');
  assert.equal(summary(block(5, 5)), '2 série · 5 opak. · pauza 90 s');
  assert.doesNotMatch(summary(block()), /undefined|×/);
});
test('assistance, rest, warm-ups and sides remain part of the preview', () => {
  const b = block(8, 5);
  b.measurementType = 'ASSISTED_REPS';
  Object.assign(b.sets[0], { type: 'warmup', restSec: 0, side: 'L' });
  b.sets[0].planned.targetAssistance = 20;
  Object.assign(b.sets[1].planned, { targetAssistance: 15, targetRir: 0 });
  assert.match(summary(b), /Rozehřátí · levá · −20 kg × 8 · pauza 0 s \/ −15 kg × 5 · RIR 0 · pauza 90 s/);
  b.measurementType = 'HEIGHT_REPS';
  b.sets[0].planned.targetHeight = 30;
  b.sets[1].planned.targetHeight = 40;
  assert.match(summary(b, false), /Warm-up · left · 30 cm × 8 .*40 cm × 5/);
});
