import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as p from "../src/shared/product/practice.js";
import * as model from "../src/shared/product/practiceOverview.js";
import * as links from "../src/shared/product/practiceLinks.js";
import * as areas from "../src/shared/product/areaReviews.js";

const end="2026-12-13";
const questions=[...p.PLAN_QS,...p.PLAN_QS_HLOUBKA,...p.PLAN_QS_STARE];
const definitions=p.HABIT_DEFAULTS.map(h=>({...h,name:h.cz}));
function fixture(edits,coll={},date=end) {
  const events=[];
  const st={edits,coll,selDate:date,has:d=>!!edits[d],habitDefs:()=>definitions,
    getDay:d=>{
      const h=edits[d]?.h || [];
      return {d,h,plan:edits[d]?.plan || {},...p.practiceHabitDay(d,h,coll)};
    },listAreas:()=>[{name:"Art"}],setOpenTarget:t=>events.push(t)};
  const period=model.overviewPeriod(date,end);
  const rows=model.overviewRows(st,period.end,definitions,questions,p.tmWbOf,x=>x);
  const dny=p.tmPraxeDny(st,{},end);
  const stats=model.overviewWeek(dny,rows,period,end);
  return {st,events,period,rows,stats,dny};
}
const done=Array(9).fill(1);
const later=done.map((x,i)=>i===3?2:x);
test("calendar weeks include body-only entries but only scored habit days affect the percentage",()=>{
  const {stats,rows}=fixture({
    "2026-12-10":{wb:{energy:4,mood:2},plan:{odnest:"One"}},
    "2026-12-11":{h:later}, "2026-12-12":{h:done},
  });
  assert.equal(rows.length,90);
  assert.deepEqual([stats.days,stats.perfect,stats.avg,stats.perfectStreak,stats.possible],[2,2,100,2,7]);
  const h=stats.habits.find(x=>x.slot===3);
  assert.deepEqual([h.done,h.deferred,h.streak],[1,1,2]);
  assert.equal(rows.at(-4).recorded,false);
  assert.equal(rows.at(-4).answers[0].text,"One");
});
test("streak crosses weeks, but incomplete past Sunday breaks it even though an open today is allowed",()=>{
  const edits=Object.fromEntries(Array.from({length:11},(_,i)=>[p.shiftISO(end,-1-i),{h:later}]));
  assert.equal(fixture(edits).stats.perfectStreak,11);
  edits["2026-12-06"]={h:[1]};
  const {stats}=fixture(edits,{},"2026-12-05");
  assert.equal(stats.perfectStreak,0);
  assert.equal(stats.habits[3].streak,0);
  assert.equal(stats.habits[0].streak,5);
  assert.equal(fixture(edits).stats.perfectStreak,6);
  assert.equal(model.overviewPeriod("2027-01-01","2027-01-02").start,"2026-12-28");
});
test("reset hides earlier answers, old habit rows follow the dated plan, future dates are excluded",()=>{
  const edits={"2026-12-10":{h:done,plan:{odnest:"hidden"}},"2026-12-11":{h:later},"2026-12-15":{h:later}};
  const {rows,stats}=fixture(edits,{praxeStart:"2026-12-11",habitSlotsBefore:{"2026-12-12":[3,7]}});
  assert.equal(stats.possible,3);
  assert.equal(stats.days,1);
  assert.equal(rows.at(-3).habits.length,2);
  assert.equal(rows.at(-4).answers.length,0);
  assert.equal(rows.at(-1).date,end);
  assert.equal(stats.habits.find(h=>h.slot===0).done,0);
});
test("semantic matches follow translated or restored habits but never unrelated renamed slots",()=>{
  assert.equal(model.practiceKind({...definitions[4],name:definitions[4].en}),"screens");
  assert.equal(model.practiceKind({...definitions[7],slot:19,practiceDefault:7}),"meditation");
  assert.equal(model.practiceKind({...definitions[3],name:"Piano"}),"");
  assert.equal(model.practiceKind({...definitions[3],cz:"Plavání"}),"");
  assert.equal(model.practiceKind({slot:3}),"");
});
const code=ts.transpileModule(readFileSync(new URL("../src/shared/ui/practiceOverview.jsx",import.meta.url),"utf8"),
  {compilerOptions:{jsx:ts.JsxEmit.React,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
const mod={exports:{}};
vm.runInNewContext(code,{module:mod,exports:mod.exports,require:id=>{
  if(id==="react")return React;
  if(id.endsWith("practice.js"))return p;
  if(id.endsWith("practiceOverview.js"))return model;
  if(id.endsWith("practiceLinks.js"))return links;
  if(id.endsWith("areaReviews.js"))return areas;
  return {PracticeInsights:()=>null,PracticeTrends:()=>null};
}});
function* tree(n){
  if(Array.isArray(n)){for(const x of n)yield* tree(x);return;}
  if(!n?.props)return;
  yield n;
  yield* tree(n.props.children);
}
const render=f=>renderToStaticMarkup(React.createElement(f));
test("select a day, open the exact journal and landscape, return to that evening without modifying any records",()=>{
  const date="2026-12-10";
  const {st,events,dny}=fixture({[date]:{h:later,wb:{energy:2,theme:"Rest"},plan:{odnest:"Leave early"}}},
    {journal:[{id:"entry",date}],compassWeeks:{"2026-12-07":{area:"Art",step:"Paint"}}});
  const props={st,questions,stats:{end,dny},L:cs=>cs,t:{},wbDates:p.tmWbDates,plain:x=>x,wbOf:p.tmWbOf,seals:[],
    go:room=>events.push(room),onDay:(d,phase)=>events.push([d,phase])};
  let pass=0;
  function Session(){
    const view=mod.exports.PracticeOverviewContent(props);
    const nodes=[...tree(view)];
    const grid=nodes.find(el=>el.type?.name==="WeekGrid");
    const cells=[...tree(grid.type(grid.props))].filter(el=>el.props["data-overview-day"]);
    assert.equal(cells.length,7);
    if(pass++===0)cells.find(el=>el.props["data-overview-day"]===date).props.onClick();
    else {
      assert.equal(cells.find(el=>el.props["aria-pressed"]).props["data-overview-day"],date);
      nodes.find(el=>el.props.children?.[0]==="Deník").props.onClick();
      nodes.find(el=>el.props["data-open-landscape"]==="").props.onClick();
      nodes.find(el=>el.props["data-open-practice"]==="vecer").props.onClick();
    }
    return view;
  }
  const doc=render(Session);
  assert.match(doc,/Leave early/);
  assert.match(doc,/Rest/);
  assert.deepEqual(JSON.parse(JSON.stringify(events)),[{kind:"journal",id:"entry"},"denik",{kind:"area",id:"Art",week:"2026-12-07"},"kompas",[date,"vecer"]]);
  st.compassAvailable=false;st.journalAvailable=false;
  assert.doesNotMatch(render(()=>mod.exports.PracticeOverviewContent({...props,L:(cz,en)=>en})),/data-open-landscape|Journal/);
});

function overviewMarkup(edits,selected=end,english=false) {
  const {st,dny}=fixture(edits,{},selected);
  const props={st,questions,stats:{end,dny,...p.tmHabitStats(dny,[],end)},
    L:(cs,en)=>english?en:cs,t:{text:"#112211",success:"#375E43"},wbDates:p.tmWbDates,
    plain:x=>x,wbOf:p.tmWbOf,seals:[],go:()=>{},onDay:()=>{}};
  return render(()=>mod.exports.PracticeOverviewContent(props));
}
const words=markup=>markup.replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim();

test("current days held stay live even on a different week and deliberate deferrals count in full",()=>{
  const edits={"2026-12-06":{h:[1]}};
  for(let i=0;i<7;i++)edits[p.shiftISO(end,-i)]={h:later};
  const text=words(overviewMarkup(edits,"2026-12-06"));
  assert.match(text,/7 dní v kuse/);
  assert.match(text,/Den držen/);
  assert.match(text,/0\/7 Udržené dny/);
  assert.doesNotMatch(text,/erfektní/);
  edits[end].h=[1];
  assert.match(words(overviewMarkup(edits)),/6 dní v kuse.*Do včerejška/);
  assert.match(words(overviewMarkup(edits,end,true)),/6 days in a row/);
});

test("zero shows the unfinished date and score or missing record, without implying a gap for a new user",()=>{
  const edits={"2026-12-11":{h:done},"2026-12-12":{h:done.slice(0,8)}};
  assert.match(words(overviewMarkup(edits)),/0 dní v kuse.*Včera.*12\. 12\..*8\/9 splněno/);
  delete edits["2026-12-12"];
  assert.match(words(overviewMarkup(edits)),/Včera.*bez záznamu návyků/);
  assert.doesNotMatch(words(overviewMarkup({})),/Včera/);
  assert.match(words(overviewMarkup({[end]:{h:Array(9).fill(2)}})),/1 den v kuse.*Den držen/);
});

test("habit grid is always visible with distinct marks and no side rule",()=>{
  const html=overviewMarkup({[end]:{h:later}});
  const grid=html.match(/<section data-habits-by-day[^]*?<\/section>/)?.[0];
  assert.ok(grid);
  assert.doesNotMatch(grid,/<details|<summary/);
  assert.equal((grid.match(/data-habit-mark="1"/g)||[]).length,8);
  assert.equal((grid.match(/data-habit-mark="2"/g)||[]).length,1);
  assert.match(grid,/data-habit-mark="0"/);
  assert.match(grid,/tm-cellpop/);
  assert.doesNotMatch(html,/border-left:/);
});
