import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as links from "../src/shared/product/practiceLinks.js";

const today = "2026-12-13";
const past = "2026-11-30";
const journal = [{date:today,id:"now"}, {date:past,id:"first"}, {date:past,id:"second"}];
test("journal links respect the selected day, optional entry and normal today composer", () => {
  const actions = [];
  const st = {coll:{journal},setOpenTarget:target=>actions.push(target)};
  const go = room=>actions.push(room);
  assert.ok(links.openPracticeJournal(st,go,today,today));
  assert.ok(links.openPracticeJournal(st,go,past,today));
  assert.ok(links.openPracticeJournal(st,go,past,today,"second"));
  assert.deepEqual(actions,["denik",{kind:"journal",id:"first"},"denik",{kind:"journal",id:"second"},"denik"]);
  assert.equal(links.practiceJournalLink(st,past,today,"now"),null);
  assert.equal(links.practiceJournalLink(st,"2026-12-02",today),null);
  assert.equal(links.practiceJournalLink({coll:{journal:[],jImported:false}},past,today),null);
});

test("a hidden or unavailable journal never opens from Practice", () => {
  for (const disabled of [{caps:{journal:false}},{journalAvailable:false}]) {
    const st = {...disabled,coll:{journal},setOpenTarget:assert.fail};
    for (const date of [past,today]) assert.equal(links.openPracticeJournal(st,assert.fail,date,today),false);
  }
});

// Inspect the rendered parents and invoke their real callbacks with the
// client or main store shape. Server rendering needs an explicit effect flush.
const noop = () => null;
const effects = [];
function view(file) {
  const src = readFileSync(new URL("../src/shared/ui/"+file+".jsx",import.meta.url),"utf8");
  const code = ts.transpileModule(src,{compilerOptions:{
    jsx:ts.JsxEmit.React, target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS,esModuleInterop:true,
  }}).outputText;
  const mod = {exports:{}};
  vm.runInNewContext(code,{module:mod,exports:mod.exports,require:id=>{
    if (id==="react") return {...React,useEffect:fn=>effects.push(fn)};
    if (id.endsWith("/practiceLinks.js")) return links;
    return {isRestLandscape:()=>false,createLandscapeSignals:()=>noop,createLandscapeEntries:()=>noop,landscapePatterns:()=>[],landscapeQuestion:()=>["Question","Question"],roomDescription:()=>["Help","Help"],TmIcon:noop,useGuideAction:noop,createIconUI:()=>({})};
  }});
  return mod.exports;
}
const {createCompassUI} = view("compass");
const {createPracticeUI} = view("practice");
function* nodes(item) {
  if (Array.isArray(item)) { for (const child of item) yield* nodes(child); return; }
  if (!item?.props) return;
  yield item;
  yield* nodes(item.props.children);
}
function render(component,props) {
  let result;
  function Session() {
    result = [...nodes(component(props))];
    effects.splice(0).forEach(effect=>effect());
    return null;
  }
  renderToStaticMarkup(React.createElement(Session));
  return result;
}
function fixture() {
  const st = {
    selDate:past, setSelDate:date=>{st.selDate=date;},
    setOpenTarget:target=>{st.openTarget=target;},
    getDay:()=>({tasks:[{id:"1",text:"Read",goal:true},{id:"2",text:"Deleted",goal:true}]}),
    listAreas:()=>[{name:"Art"}],allGoals:()=>[{name:"Read",status:"In progress"}],
    addGoal:assert.fail,updateDay:assert.fail,coll:{journal},jTags:()=>[],
  };
  const go=page=>{st.page=page;};
  const deps={useStore:()=>st,useT:()=>({t:{}}),L:cs=>cs,todayISO:()=>today,
    Check:noop,LinkPill:noop,TmIcKompas:noop,TmIcPraxe:noop,DayTasks:noop,
    journalArchive:[{d:past,n:"Archive",b:"Historical note"}],jCanonTag:v=>v,
    PRIO_ORDER:{},PL:v=>v,hexA:v=>v,pProse:()=>({}),tmPlain:v=>v||"",subLabel:()=>({})};
  return {st,go,...createCompassUI(deps),...createPracticeUI(deps)};
}

test("the day accordion opens the chosen entry and never routes an archive row to another entry",()=>{
  const {st,go,JournalOfDay}=fixture();
  let step=0;
  function Session(){
    const controls=[...nodes(JournalOfDay({date:past,go}))];
    const rows=controls.filter(n=>n.props.className==="tm-nav-item");
    const link=controls.find(n=>n.props.label==="Otevřít zápis v Deníku");
    assert.equal(rows.length,3);
    if (step===0) rows[1].props.onClick();
    if (step===1) {
      link.props.onClick();
      assert.equal(st.openTarget.id,"second");
      assert.equal(st.page,"denik");
      rows[2].props.onClick();
    }
    if (step===2) assert.equal(link,undefined);
    step++;
    return null;
  }
  renderToStaticMarkup(React.createElement(Session));
  assert.equal(step,3);
});

test("a linked day task opens its goal in Compass without opening the workshop or creating a duplicate",()=>{
  for (const main of [true,false]) {
    const {st,go,DayTasks,PageDivine}=fixture();
    if (main) st.go=go;
    const buttons=()=>render(DayTasks,{date:past}).filter(n=>n.props.className==="tm-goallink");
    const active=buttons();
    assert.equal(active.length,1,"deleted goal has no empty drawer link");
    active[0].props.onClick();
    if (main) assert.equal(st.page,"kompas");
    assert.equal(st.openTarget.kind,"goal");
    const home=render(PageDivine,{go});
    assert.equal(home.find(n=>n.type?.name==="GoalDetail").props.name,"Read");
    assert.equal(st.openTarget,null);
    st.compassAvailable=false;
    assert.equal(buttons().length,0);
  }
});

test("Compass opens a historical landscape week and Today's practice resets the day",()=>{
  const {st,go,PageDivine}=fixture();
  st.openTarget={kind:"area",id:"Art",week:past};
  const home=render(PageDivine,{go});
  const detail=home.find(n=>n.type?.name==="AreaDetail");
  assert.equal(detail.props.initialWeek,past);
  assert.equal(detail.props.name,"Art");
  assert.equal(st.openTarget,null);
  home.find(n=>n.props.label==="Dnešní praxe").props.onClick();
  assert.equal(st.selDate,today);
  assert.equal(st.page,"praxe");
});
