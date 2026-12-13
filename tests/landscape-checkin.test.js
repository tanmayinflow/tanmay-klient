import test from "node:test";
import assert from "node:assert/strict";
import { AREAS, defaultLandscapes, isRestLandscape } from "../src/shared/product/practice.js";
import { areaReviewDraft, areaReviewFor, areaReviewRow, areaReviewWeeks, saveLandscapeWeek, changeAreaRating } from "../src/shared/product/areaReviews.js";
import { landscapeIntention, landscapeQuestion, roomDescription, quickDraft, quickReady, saveQuickReviews } from "../src/shared/product/landscapeCheckin.js";

const week="2026-12-07";
const last="2026-11-30";
const next="2026-12-14";
const basis={dulezitost:4,zit:3,spaceNext:"more",reflection:"  One evening  "};
const prepare=()=>saveLandscapeWeek({areaMonths:{Art:{I:7}},areaMeta:{Art:{intention:"Play"}}},"Art",week,basis,2,
  {before:null,choice:{area:"Art",step:"Play after tea"}});
const patch=(coll,name,changes)=>({name,draft:{...quickDraft(coll.areaVlq?.[name],week),...changes}});

test("12 distinct bilingual prompts and intentions including the default Rest and play landscape",()=>{
  assert.equal(AREAS.length,12);
  for(const locale of [0,1]) {
    const prompts=AREAS.map(a=>landscapeQuestion(a.name)[locale]);
    assert.equal(new Set(prompts).size,12);
    const intentions = AREAS.map(a=>landscapeIntention(a.name,{},locale ? "en" : "cs"));
    assert.equal(new Set(intentions).size,12);
    assert.ok(intentions.every(text=>text.length>35));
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

test("a custom rest area keeps its identity and the user may remove the default",()=>{
  assert.equal(defaultLandscapes(new Set(),[]).length,12);
  for (const name of ["Odpočinek a hra","Rest and play"," ODPOČINEK A HRA "]) {
    const custom={name,user:true};
    const list=[...defaultLandscapes(new Set(),[custom]),custom];
    assert.deepEqual(list.filter(a=>isRestLandscape(a.name)),[custom]);
    assert.equal(defaultLandscapes(new Set([name]),[]).length,11);
    assert.equal(landscapeIntention(name,{intention:"My own"},"cs"),"My own");
    assert.equal(landscapeIntention(name,{intention:""},"cs"),"");
  }
  assert.equal(landscapeIntention("custom",{},"cs"),"");
});

test("withdrawal removes a saved rating from history and keeps its writing, focus and other weeks intact",()=>{
  const coll=saveLandscapeWeek(prepare(),"Art",last,basis,1);
  const rating=areaReviewFor(coll.areaVlq.Art,week);
  const off=changeAreaRating(coll,"Art",week,rating,8,true);
  assert.equal(areaReviewFor(off.areaVlq.Art,week),null);
  assert.deepEqual(areaReviewWeeks(off.areaVlq.Art,week),[last]);
  assert.strictEqual(off.compassWeeks,coll.compassWeeks);
  assert.equal(areaReviewDraft(off.areaVlq.Art,week).reflection,"One evening");
  assert.equal(areaReviewDraft(off.areaVlq.Art,week).zit,0);
  assert.strictEqual(changeAreaRating(off,"Art",week,rating,9,false),off);
  const restore=changeAreaRating(off,"Art",week,areaReviewRow(off.areaVlq.Art,week),10,false);
  assert.deepEqual(restore,coll);
  assert.strictEqual(changeAreaRating(coll,"Art",week,{reviewedAt:99},12,true),coll);
});

test("quick withdrawal can be combined with a fresh rating without losing text and prior plans",()=>{
  const coll=prepare();
  const updates=[patch(coll,"Art",{withdraw:true,zit:0}),patch(coll,"Body",{dulezitost:4,zit:1})];
  const off=saveQuickReviews(coll,week,updates,AREAS,week,4);
  assert.equal(areaReviewFor(off.areaVlq.Art,week),null);
  assert.equal(areaReviewFor(off.areaVlq.Body,week).zit,1);
  const newer=saveQuickReviews(off,week,[patch(off,"Art",{dulezitost:4,zit:5})],AREAS,week,5);
  assert.equal(areaReviewFor(newer.areaVlq.Art,week).reflection,"One evening");
  assert.equal(areaReviewFor(newer.areaVlq.Art,week).plannedStep,"Play after tea");
  assert.strictEqual(saveQuickReviews(newer,week,updates,AREAS,week,6),newer);
});
