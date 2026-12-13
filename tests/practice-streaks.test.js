import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HABIT_DEFAULTS, practiceHabitDay, withPracticeHabits, restorePracticeHabitDefaults,
  tmPraxeDny, tmHabitStats, practiceWindow,
} from '../src/shared/product/practice.js';
import { practiceReviewSummary, bodyChartRuns } from '../src/shared/product/practiceReview.js';

const today = '2026-12-13';
const day = (d, h, coll = {}) => ({ d, h, ...practiceHabitDay(d, h, coll) });
const held = [1,1,1,1,1,1,1,1,2];
const rest = Array(9).fill(2);
const partial = [1,1,1,1,1,1,1,2,0];
const stats = (days, end = today) => tmHabitStats(days, [0,7,8], end);

test('completed and deliberately set-aside habits both count, without erasing the difference', () => {
  const full = day(today, held);
  assert.deepEqual([full.c, full.r, full.n, full.p], [9,1,9,100]);
  assert.equal(held[8], 2);
  const partly = day(today, partial);
  assert.deepEqual([partly.c, partly.r, partly.n, partly.p], [8,1,9,89]);
  const allRest = day('2026-12-12', rest);
  assert.deepEqual([allRest.c, allRest.r, allRest.n, allRest.p], [9,9,9,100]);
  const s = stats([allRest, full]);
  assert.deepEqual([s.avg, s.perfect, s.perfectStreak, s.streaks[8], s.totals[8]], [100,2,2,2,2]);
  assert.equal(stats([day(today, [], {habitDefs:[]})]).perfect, 0);
  assert.equal(stats([partly]).perfect, 0);
});

test('today is still open, yesterday is final, and future or invalid entries are excluded', () => {
  const entries = {
    '2026-12-10': held, '2026-12-11': rest, '2026-12-12': held, [today]: partial,
    '2026-12-14': held, '2026-11-31': held, '2026-12-06': [], '2026-12-05': held,
  };
  const st = {edits: entries, has: d => d !== '2026-12-05', getDay: d => day(d, entries[d])};
  const days = tmPraxeDny(st, {}, today);
  assert.deepEqual(days.map(d=>d.d), ['2026-12-10','2026-12-11','2026-12-12',today]);
  const s = stats(days);
  assert.deepEqual([s.perfectStreak,s.perfect,s.streaks[0],s.streaks[7],s.streaks[8]], [3,3,4,4,3]);
  assert.equal(stats(days, '2026-12-14').perfectStreak, 0);
  assert.equal(stats(days.slice(0,3)).perfectStreak, 3);
  assert.equal(stats(days.slice(0,2)).perfectStreak, 0);
  entries[today] = held;
  assert.equal(stats(tmPraxeDny(st, {}, today)).perfectStreak, 4);
  entries[today] = partial;
  assert.equal(stats(tmPraxeDny(st, {}, today)).perfectStreak, 3);
});

test('missing calendar dates break streaks, leave empty chart slots and allow backfilling', () => {
  const mon = day('2026-12-07', held), sat = day('2026-12-12', held);
  assert.equal(stats([mon,sat]).perfectStreak, 1);
  assert.equal(stats([mon,sat]).streaks[8], 1);
  assert.deepEqual(practiceWindow([mon,sat], today, 7).map(d=>d?.d), [mon.d,undefined,undefined,undefined,undefined,sat.d,undefined]);
  const sun = day(today, held);
  assert.equal(stats([mon, sun]).perfectStreak, 1);
  assert.equal(stats([mon, sat, sun]).perfectStreak, 2);
  for(const [prev, now] of [['2026-12-31','2027-01-01'],['2026-03-29','2026-03-30'],['2026-10-25','2026-10-26'],['2028-02-29','2028-03-01']]){
    assert.equal(stats([day(prev,rest),day(now,held)],now).perfectStreak,2);
  }
});

test('adding or archiving a habit cannot rewrite prior days, including across reload and multiple same-day edits', () => {
  const first = withPracticeHabits({}, [...HABIT_DEFAULTS,{slot:10,name:'A'}], today);
  const second = withPracticeHabits(first, first.habitDefs.map(h=>h.slot===0?{...h,archived:true}:h), today);
  const third = withPracticeHabits(second, second.habitDefs.filter(h=>h.slot!==10), '2026-12-15');
  const coll = JSON.parse(JSON.stringify(third));
  const old = day('2026-12-12',held,coll);
  assert.deepEqual([old.p,old.n,old.c], [100,9,9]);
  const middle = day(today,held,coll);
  assert.deepEqual([middle.p,middle.n,middle.c], [89,9,8]);
  assert.ok(middle.habitSlots.includes(10));
  assert.equal(day('2026-12-15',held,coll).n,8);
  assert.equal(withPracticeHabits({},[...HABIT_DEFAULTS].reverse(),today).habitSlotsBefore,undefined);
  assert.equal(withPracticeHabits({},HABIT_DEFAULTS.map(h=>({...h,name:'new'})),today).habitSlotsBefore,undefined);
});

test('restoring defaults preserves old slots, does not fill missing marks or bridge a gap', () => {
  const coll = restorePracticeHabitDefaults({habitDefs:[{slot:17,name:'Own'}]}, {}, [], today);
  const h = Array(18).fill(0); h[17] = 2;
  const old = day('2026-12-12',h,coll);
  assert.equal(old.p,100); assert.deepEqual(old.habitSlots,[17]);
  assert.equal(day(today,h,coll).c,0);
  assert.equal(stats([old]).perfectStreak,1);
  const empty = withPracticeHabits({habitDefs:[]},HABIT_DEFAULTS,today);
  assert.equal(day('2026-12-12',held,empty).n,0);
});

test('missing or invalid body measurements interrupt their own line only, and the calendar preserves gaps', () => {
  const rows = [{date:'2026-12-10', wb:{energy:4,well:2}},{date:'2026-12-11',wb:{sleep:8,well:3}},{date:'2026-12-12',wb:{energy:4,well:4}}];
  assert.deepEqual(bodyChartRuns(rows,'energy'),[[[0,4]],[[2,4]]]);
  assert.deepEqual(bodyChartRuns(rows,'well'),[[[0,2],[1,3],[2,4]]]);
  assert.equal(practiceReviewSummary(rows,today,[]).metrics.energy.average,4);
  assert.deepEqual(bodyChartRuns([{wb:{energy:'4'}},{wb:{energy:0}},null,{wb:{energy:9}},{wb:{energy:1}}],'energy'),[[[0,4]],[[4,1]]]);
});
