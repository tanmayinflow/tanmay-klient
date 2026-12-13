import test from "node:test";
import assert from "node:assert/strict";
import {
  areaReviewFor, areaReviewDraft, saveAreaReview, areaImportanceDue,
  compassFocus, saveCompassFocus, renameCompassFocus, saveLandscapeWeek,
} from "../src/shared/product/areaReviews.js";

const monday = "2026-12-07";
const sunday = "2026-12-13";
const next = "2026-12-14";
const first = {area:"Friendship", step:"Call on Friday"};
const other = {area:"Body", step:"Take a walk"};
const areas = [{name:"Friendship"},{name:"Body"}];
const review = {dulezitost:4, zit:3, spaceNext:"less"};

test("importance is requested once per quarter, may change earlier and never backfills earlier weeks", () => {
  const prior = saveAreaReview({}, "Body", "2026-09-28", review, 1);
  assert.equal(areaImportanceDue({},monday),true);
  assert.equal(areaImportanceDue(prior.areaVlq.Body,"2026-10-04"),false);
  assert.equal(areaImportanceDue(prior.areaVlq.Body,"2026-10-05"),true);
  const c = saveAreaReview(prior,"Body",monday,review,2);
  assert.equal(areaImportanceDue(c.areaVlq.Body,next),false);
  assert.equal(areaImportanceDue(c.areaVlq.Body,"2027-01-04"),true);
  assert.deepEqual(areaReviewDraft(c.areaVlq.Body,next),{dulezitost:4,zit:0,nextStep:""});
  const changed=saveAreaReview(c,"Body",next,{...review,dulezitost:2},3);
  assert.equal(areaReviewFor(changed.areaVlq.Body,monday).dulezitost,4);
  assert.equal(areaReviewDraft(changed.areaVlq.Body,"2026-12-21").dulezitost,2);
});

test("room preference can be changed or cleared without inventing a next step", () => {
  let c={};
  for (const spaceNext of ["less","same","more",null,"other"]) {
    c=saveAreaReview(c,"Body",monday,{...review,spaceNext},1);
    const value=areaReviewDraft(c.areaVlq.Body,sunday);
    assert.equal(value.spaceNext,["less","same","more"].includes(spaceNext)?spaceNext:undefined);
    assert.equal(value.nextStep,"");
    assert.equal(compassFocus(c,sunday,areas),null);
  }
});

test("one landscape per Monday week, optional step, explicit replace, hidden and renamed areas", () => {
  const initial={journal:[{text:"PRIVATE"}],areaMonths:{Body:{legacy:2}}};
  const c=saveCompassFocus(initial,sunday,first,null);
  assert.deepEqual(compassFocus(c,monday,areas),first);
  assert.equal(compassFocus(c,monday,[areas[1]]),null);
  assert.equal(compassFocus(c,next,areas),null);
  assert.equal(c.areaVlq,undefined);
  assert.equal(c.edits,undefined);
  assert.strictEqual(c.journal,initial.journal);
  assert.strictEqual(c.areaMonths,initial.areaMonths);
  assert.strictEqual(saveCompassFocus(c,monday,other,null),c);
  const updated=saveCompassFocus(c,monday,{area:"Body",step:"   "},first);
  assert.deepEqual(compassFocus(updated,sunday,areas),{area:"Body",step:""});
  assert.deepEqual(compassFocus(c,sunday,areas),first);
  const renamed=renameCompassFocus(c,"Friendship","People");
  assert.deepEqual(compassFocus(renamed,monday,[{name:"People"}]),{...first,area:"People"});
  assert.equal(compassFocus(saveCompassFocus(c,sunday,null,first),monday,areas),null);
  assert.strictEqual(saveCompassFocus(c,"2027-02-31",first,null),c);
  assert.strictEqual(saveCompassFocus(c,next,{area:"",step:"no"},null),c);
});

test("next week is independent of this week. A different review does not take over a chosen focus", () => {
  const c=saveCompassFocus({},monday,first,null);
  const a=saveLandscapeWeek(c,"Body",sunday,review,1,{choice:other,before:null});
  assert.deepEqual(compassFocus(a,sunday,areas),first);
  assert.deepEqual(compassFocus(a,next,areas),other);
  assert.equal(areaReviewFor(a.areaVlq.Body,next),null);
  const b=saveLandscapeWeek(a,"Friendship",sunday,review,2);
  assert.deepEqual(compassFocus(b,next,areas),other);
  assert.strictEqual(saveLandscapeWeek(b,"Friendship",sunday,review,3,{choice:first,before:null}),b);
  assert.strictEqual(saveLandscapeWeek(b,"Friendship",sunday,{...review,zit:0},4,{choice:first,before:other}),b);
  const picked=saveLandscapeWeek(b,"Friendship",sunday,review,5,{choice:first,before:other});
  assert.deepEqual(compassFocus(picked,next,areas),first);
  assert.deepEqual(areaReviewFor(picked.areaVlq.Body,sunday),areaReviewFor(a.areaVlq.Body,sunday));
});

test("legacy steps, scores and skipped weeks remain untouched, no automatic task",()=>{
  const legacy=saveAreaReview({}, "Body", monday, {...review,nextStep:"Previous text"},1);
  const later=saveLandscapeWeek(legacy,"Body",sunday,{dulezitost:3,zit:4},2);
  assert.equal(areaReviewFor(later.areaVlq.Body,monday).nextStep,"Previous text");
  assert.equal(compassFocus(later,next,areas),null);
  assert.equal(later.tasks,undefined);
  assert.equal(later.edits,undefined);
});

test("Monday's choice cannot overwrite the step saved in Sunday's review",()=>{
  const legacy=saveAreaReview({}, "Body", monday, {...review,nextStep:"Earlier note"},1);
  const a=saveLandscapeWeek(legacy,"Body",sunday,review,2,{choice:other,before:null});
  const b=saveLandscapeWeek(a,"Body",sunday,{...review,zit:5},3);
  const c=saveCompassFocus(b,next,first,other);
  const row=areaReviewFor(c.areaVlq.Body,sunday);
  assert.equal(row.plannedStep,other.step);
  assert.equal(row.nextStep,"Earlier note");
  assert.equal(row.zit,5);
  assert.deepEqual(compassFocus(c,next),first);
  assert.equal(areaReviewFor(saveCompassFocus(c,next,null,first).areaVlq.Body,sunday).plannedStep,other.step);
  const cancelled=saveLandscapeWeek(b,"Body",sunday,review,4,{choice:null,before:other});
  assert.equal(areaReviewFor(cancelled.areaVlq.Body,sunday).plannedStep,undefined);
  assert.equal(areaReviewFor(cancelled.areaVlq.Body,sunday).nextStep,"Earlier note");
});
