import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as reviews from "../src/shared/product/areaReviews.js";
import * as goals from "../src/shared/product/compass.js";

const source = readFileSync(new URL("../src/shared/ui/compass.jsx",import.meta.url), "utf8");
const code = ts.transpileModule(source,{compilerOptions:{
  jsx:ts.JsxEmit.React, target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS, esModuleInterop:true,
}}).outputText;
const mod = {exports:{}};
const noop = () => null;
vm.runInNewContext(code,{module:mod,exports:mod.exports,require:id=>{
  if (id==="react") return React;
  if (id.endsWith("/areaReviews.js")) return reviews;
  if (id.endsWith("/compass.js")) return goals;
  return {isRestLandscape:()=>false,createLandscapeSignals:()=>noop,createLandscapeEntries:()=>noop,landscapePatterns:()=>[],landscapeQuestion:()=>["Question","Question"],roomDescription:()=>["Help","Help"],TmIcon:noop,tmIconId:noop,useGuideAction:noop,createIconUI:()=>({TmObjIcon:noop})};
}});
const monday="2026-12-07";
const next="2026-12-14";
const fixture = (initial={},lang="cs")=>{
  const st = {
    coll:initial, listAreas:()=>[{name:"Body"},{name:"Art"}],
    allGoals:()=>Array.from({length:7},(_,i)=>({name:"Goal "+i,status:"In progress",prio:"Normal"})),
    areaVlqOf:n=>st.coll.areaVlq?.[n] || {}, persistColl:fn=>{st.coll=fn(st.coll);},
    getDay:()=>({tasks:[]}),
  };
  const kids=({children})=>children;
  const ui = mod.exports.createCompassUI({
    useStore:()=>st,useT:()=>({t:{text:"#141414",bg:"#ffffff",accent:"#743b16"}}),
    todayISO:()=>monday,L:(cs,en)=>lang==="cs"?cs:en,getLang:()=>lang,PL:x=>x,
    areaClean:n=>n,areaLabel:n=>n,PRIO_ORDER:{Normal:1},AREA_ICON:{},
    PageTitle:kids,Eyebrow:kids,DayTasks:noop,Divider:noop,LinkPill:noop,TmIcKompas:noop,
    pProse:()=>({}),fieldStyle:()=>({}),
  });
  return {st,ui};
};
const html=(component,props={})=>renderToStaticMarkup(React.createElement(component,props));
const text=markup=>markup.replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim();
function* tree(node) {
  if(Array.isArray(node)){for(const child of node) yield* tree(child);return;}
  if(!node?.props) return;
  yield node;
  yield* tree(node.props.children);
}
const find=(v,kind)=>[...tree(v)].find(el=>el.type?.name===kind);
const button=(v,label)=>[...tree(v)].find(el=>el.type==="button"&&el.props.children===label).props;

test("Compass places the weekly choice after In motion, keeps six active goals and removes completion counters",()=>{
  for (const lang of ["cs","en"]) {
    const {ui}=fixture({},lang);
    const home=text(html(ui.PageDivine));
    assert.match(home,lang==="cs"?/Dnešní krok.*V pohybu.*Goal 5.*Tento týden.*Krajina.*Dílna/:/Today(?:'|&#x27;)s step.*In motion.*Goal 5.*This week.*The landscape.*The workshop/);
    assert.doesNotMatch(home,/Goal 6|0 z 2 zhodnoceno|0 of 2 reviewed/);
    assert.doesNotMatch(text(html(ui.AreaTable)),/krajin zhodnoceno|landscapes reviewed/);
  }
});

test("week choice is explicitly saved once with its own step, never a day task or rating",()=>{
  const {ui,st}=fixture();
  let round=0;
  function Session(){
    const weekly=find(ui.PageDivine({}),"ThisWeek");
    const editor=weekly.type(weekly.props);
    const v=editor.type(editor.props);
    if(round===0) [...tree(v)].find(n=>n.type==="select").props.onChange({target:{value:"Art"}});
    if(round===1) find(v,"StepInput").props.onChange("Paint");
    if(round===2) {
      assert.equal(st.coll.compassWeeks,undefined);
      button(v,"Uložit").onClick();
    }
    round++;
    return v;
  }
  assert.match(text(html(Session)),/Art.*Paint/);
  assert.deepEqual(reviews.compassFocus(st.coll,monday),{area:"Art",step:"Paint"});
  assert.equal(st.coll.areaVlq,undefined);
  assert.equal(st.coll.tasks,undefined);
  assert.equal(reviews.compassFocus(st.coll,next),null);
});

test("weekly review reuses importance, saves room and a single optional choice for the following week",()=>{
  const c=reviews.saveAreaReview({},"Body","2026-11-30",{dulezitost:4,zit:1},1);
  const {ui,st}=fixture(c);
  let round=0;
  function Review(){
    const editor=find(ui.AreaVlq({name:"Body"}),"AreaWeekEditor");
    const v=editor.type(editor.props);
    const scores=[...tree(v)].filter(n=>n.type?.name==="AreaScore");
    if(round===0){
      assert.equal(scores.length,1);
      assert.equal(scores[0].props.value,0);
      assert.match(scores[0].props.label,/prostoru/);
      scores[0].props.onChange(3);
    }
    if(round===1) button(v,"Více").onClick();
    if(round===2) [...tree(v)].find(n=>n.type==="input"&&n.props.type==="checkbox").props.onChange({target:{checked:true}});
    if(round===3) find(v,"StepInput").props.onChange("Leave early");
    if(round===4 || round===5) [...tree(v)].find(n=>n.type==="input"&&n.props.type==="checkbox").props.onChange({target:{checked:round===5}});
    if(round===6){
      assert.equal(find(v,"StepInput").props.value,"Leave early");
      assert.equal(reviews.areaReviewFor(st.areaVlqOf("Body"),monday),null);
      button(v,"Uložit hodnocení týdne").onClick();
    }
    round++;
    return v;
  }
  html(Review);
  const row=reviews.areaReviewFor(st.areaVlqOf("Body"),monday);
  assert.deepEqual([row.dulezitost,row.zit,row.spaceNext],[4,3,"more"]);
  assert.deepEqual(reviews.compassFocus(st.coll,next),{area:"Body",step:"Leave early"});
  assert.equal(reviews.compassFocus(st.coll,monday),null);
  assert.match(text(html(ui.AreaVlq,{name:"Art"})),/Jak moc mi na této krajině záleží/);
});

test("history shows the step saved at review time even after a new plan for the same landscape",()=>{
  const prior="2026-11-30";
  const c=reviews.saveLandscapeWeek({},"Body",prior,{dulezitost:4,zit:3},1,{choice:{area:"Body",step:"Early walk"},before:null});
  const changed=reviews.saveCompassFocus(c,monday,{area:"Body",step:"Stretch"},reviews.compassFocus(c,monday));
  const {ui}=fixture(changed);
  const history=html(ui.AreaVlq,{name:"Body",initialWeek:prior}).split("</h3>").pop();
  assert.match(text(history),/Krok na další týden · Early walk/);
  assert.doesNotMatch(text(history),/Krok na další týden · Stretch/);
});
