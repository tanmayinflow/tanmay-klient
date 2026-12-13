import test from "node:test";
import assert from "node:assert/strict";
import { AREAS } from "../src/shared/product/practice.js";
import { areaReviewDraft, areaReviewFor, saveLandscapeWeek } from "../src/shared/product/areaReviews.js";
import { landscapeQuestion, roomDescription, quickDraft, quickReady, saveQuickReviews } from "../src/shared/product/landscapeCheckin.js";

const week="2026-12-07";
const last="2026-11-30";
const next="2026-12-14";
const basis={dulezitost:4,zit:3,spaceNext:"more",reflection:"  One evening  "};
const prepare=()=>saveLandscapeWeek({areaMonths:{Art:{I:7}},areaMeta:{Art:{intention:"Play"}}},"Art",week,basis,2,
  {before:null,choice:{area:"Art",step:"Play after tea"}});
const patch=(coll,name,changes)=>({name,draft:{...quickDraft(coll.areaVlq?.[name],week),...changes}});

test("11 distinct bilingual prompts and an opt-in rest template, no automatic new landscape",()=>{
  assert.equal(AREAS.length,11);
  for(const locale of [0,1]) {
    const prompts=AREAS.map(a=>landscapeQuestion(a.name)[locale]);
    assert.equal(new Set(prompts).size,11);
    assert.ok(prompts.every(t=>t.endsWith("?")));
    assert.equal(new Set([1,2,3,4,5].map(i=>roomDescription(i)[locale])).size,5);
  }
  assert.deepEqual(landscapeQuestion("Odpočinek a hra"),landscapeQuestion("Rest and play"));
  assert.notDeepEqual(landscapeQuestion("Odpočinek a hra"),landscapeQuestion("custom"));
});

test("quick save updates only touched areas and retains weekly reflection, focus, archive and other fields",()=>{
  const coll=prepare();
  const updates=[patch(coll,"Art",{zit:1}),patch(coll,"Body",{dulezitost:3,zit:5})];
  const saved=saveQuickReviews(coll,week,updates,AREAS,"2026-12-13",6);
  assert.deepEqual(areaReviewFor(saved.areaVlq.Art,week),{...areaReviewFor(coll.areaVlq.Art,week),zit:1,reviewedAt:6});
  assert.equal(saved.areaVlq.Body.weeks[week].zit,5);
  assert.deepEqual(Object.keys(saved.areaVlq),["Art","Body"]);
  assert.strictEqual(saved.areaMonths,coll.areaMonths);
  assert.strictEqual(saved.areaMeta,coll.areaMeta);
  assert.strictEqual(saved.compassWeeks,coll.compassWeeks);
  assert.equal(saved.areaVlq.Art.weeks[week].reflection,"One evening");
  assert.equal(saved.areaVlq.Art.weeks[week].plannedStep,"Play after tea");
  assert.equal(areaReviewDraft(saved.areaVlq.Art,next).reflection,undefined);
  assert.equal(areaReviewDraft(saved.areaVlq.Art,week).reflection,"One evening");
  const clear=saveLandscapeWeek(saved,"Art",week,{...basis,reflection:"  "},7);
  assert.equal(areaReviewFor(clear.areaVlq.Art,week).reflection,undefined);
});

test("quick entry requires importance when due, rejects conflicts, missing areas and late saves as one transaction",()=>{
  const coll=prepare();
  const art=patch(coll,"Art",{zit:2});
  const body=patch(coll,"Body",{zit:4});
  assert.equal(quickReady(coll,week,[art],AREAS),true);
  assert.equal(quickReady(coll,week,[art],[]),false);
  assert.equal(quickReady(coll,week,[],AREAS),false);
  assert.strictEqual(saveQuickReviews(coll,week,[art,body],AREAS,week,3),coll);
  assert.strictEqual(saveQuickReviews(coll,week,[art],AREAS,next,3),coll);
  const remote=saveLandscapeWeek(coll,"Art",week,{...basis,reflection:"From phone"},8);
  assert.strictEqual(saveQuickReviews(remote,week,[art],AREAS,week,9),remote);
  const earlier=saveLandscapeWeek({},"Art",last,basis,1);
  assert.equal(quickDraft(earlier.areaVlq.Art,week).dulezitost,4);
  assert.equal(quickDraft(earlier.areaVlq.Art,"2027-01-04").dulezitost,0);
});
