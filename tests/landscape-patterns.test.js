import test from "node:test";
import assert from "node:assert/strict";
import { landscapePatterns } from "../src/shared/product/landscapePatterns.js";
import { shiftAreaReviewWeek, saveAreaReview, saveCompassFocus } from "../src/shared/product/areaReviews.js";
import { shiftISO } from "../src/shared/product/practice.js";

const week = "2026-03-30";
const ago = n => shiftAreaReviewWeek(week,-n);
const name = "Body", other = "Friendship";
const areas = [{name},{name:other}];
const rate = (coll,n,zit,spaceNext,area=name,dulezitost=4) =>
  saveAreaReview(coll,area,ago(n),{dulezitost,zit,spaceNext},1);
const patterns = (coll,options={}) => landscapePatterns({
  name,areas,coll,week,reviewOf:key=>coll.areaVlq?.[key],...options,
});
const ids = result => result.map(r => r.id);

test("landscape observations distinguish high importance from a repeated explicit wish", () => {
  for (const choice of ["more","less"]) {
    let coll = {};
    for (const n of [0,1,2,4,5,7]) coll = rate(coll,n,3,n === 4 ? undefined : choice,name,n === 5 ? 2 : 5);
    const result = patterns(coll);
    assert.deepEqual(ids(result),[choice]);
    assert.deepEqual(result[0].weeks,[0,1,2,4,5,7].map(ago));
    assert.match(result[0].cs,/4×/);
    assert.deepEqual(patterns(rate(coll,2,3,choice,name,2)),[]);
    assert.deepEqual(patterns(rate(coll,0,3,"same")),[]);
    assert.deepEqual(patterns(rate(coll,0,3,choice,name,1)),[]);
    assert.deepEqual(patterns(coll,{week:ago(-1)}),[]);
    assert.deepEqual(patterns(coll,{areas:[{name:other}]}),[]);
    assert.deepEqual(patterns(coll,{week:"2026-02-31"}),[]);
  }
});

test("focus needs three consecutive choices, even without any ratings", () => {
  let coll = {};
  for (const n of [-1,0,2,3]) coll = saveCompassFocus(coll,ago(n),{area:name},null);
  assert.deepEqual(patterns(coll),[]);
  coll = saveCompassFocus(coll,ago(1),{area:name},null);
  const [focus] = patterns(coll);
  assert.equal(focus.id,"focus");
  assert.deepEqual(focus.weeks,[0,1,2].map(ago));
});

function history() {
  let coll = {};
  for (const n of [-1,0,1,2,3,4,5,6,7,8,9,10,11,27]) {
    coll = rate(coll,n,n === 11 ? 3 : n <= 5 ? 4 : 1);
    coll = rate(coll,n,2,n <= 5 ? "more" : "same",other);
  }
  return coll;
}

test("paired choice counts only closed, shared, non-neutral reviews and explicit preferences", () => {
  const coll = history();
  const result = patterns(coll);
  assert.deepEqual(ids(result),["together"]);
  const [pair] = result;
  assert.equal(pair.other,other);
  assert.match(pair.cs,/\{other\}/);
  assert.match(pair.en,/5 out of 5.*0 out of 5/);
  assert.deepEqual(pair.weeks,Array.from({length:10},(_,i)=>ago(i+1)));
  assert.deepEqual(patterns(coll,{areas:[{name}]}),[]);
  assert.deepEqual(patterns(rate(coll,1,5,undefined,other)),[]);
  let diluted = coll;
  for (const n of [1,2,3]) diluted = rate(diluted,n,5,"same",other);
  assert.deepEqual(patterns(diluted),[]);
});

test("practice comparisons require four measured days per week and five full pairs per group", () => {
  const coll = history();
  const before = JSON.stringify(coll);
  const days = new Map();
  for (let n=1;n<=10;n++) {
    for (let d=0;d<(n<=5 ? 4 : 7);d++) {
      days.set(shiftISO(ago(n),d),{wb:{sleep:n<=5 ? "8.5" : 7,energy:n<=5 ? 2 : 4}});
    }
  }
  const opts = {areas:[{name}],dayAt:date=>days.get(date)};
  const result = patterns(coll,opts);
  assert.deepEqual(ids(result),["sleep","energy"]);
  assert.deepEqual(result[0].weeks,Array.from({length:10},(_,i)=>ago(i+1)));
  assert.match(result[0].cs,/8,5 h.*7,0 h/);
  assert.match(result[1].en,/2\.0\/5.*4\.0\/5/);
  assert.equal(JSON.stringify(coll),before);
  assert.deepEqual(patterns({...coll,praxeStart:ago(9)},opts),[]);
  days.set(ago(1),{wb:{sleep:" ",energy:0}});
  assert.deepEqual(patterns(coll,opts),[]);
  days.set(ago(1),{wb:{sleep:0,energy:99}});
  assert.deepEqual(ids(patterns(coll,opts)),["sleep"]);
});

test("small differences and isolated outliers do not produce observations", () => {
  const coll = history();
  assert.deepEqual(patterns(coll,{areas:[{name}],dayAt:d=>({
    wb:{sleep:d>=ago(1) ? 11 : 8,energy:d>=ago(5) ? 3.2 : 3},
  })}),[]);
});
