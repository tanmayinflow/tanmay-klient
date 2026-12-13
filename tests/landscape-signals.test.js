import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as p from "../src/shared/product/practice.js";
import * as model from "../src/shared/product/landscapeSignals.js";
import * as areas from "../src/shared/product/areaReviews.js";

const week="2026-12-28",today="2027-01-02";
const defs=p.HABIT_DEFAULTS.map(def=>({...def,name:def.cz}));
const records={
  "2026-12-27":{wb:{sleep:4}},
  "2026-12-28":{wb:{sleep:7.5,energy:5,mood:0},h:[0,1,1,1,0,0,0,1,1]},
  "2026-12-29":{wb:{sleep:8,energy:3,mood:2},h:[0,1,2,2,1,0,0,2,2]},
  "2026-12-30":{wb:{sleep:null,energy:0,mood:7}},
  "2026-12-31":{wb:{sleep:" ",energy:-1}},
  "2027-01-03":{wb:{sleep:2,energy:2},h:[0,0,2]},
};
function fixture(patch={}) {
  const calls=[];
  const st={coll:{},edits:records,habitDefs:()=>defs,has:d=>!!records[d],
    getDay:d=>({...records[d],habitSlots:defs.map(h=>h.slot)}),
    setSelDate:d=>calls.push(d),setOpenTarget:target=>calls.push(target),...patch};
  const rows=(name,opts={})=>model.landscapeSignals({name,week,today,st,role:"owner",...opts});
  const open=(row,i=0)=>model.openLandscapeSignal(st,key=>calls.push(key),"owner",row,row.items[i]);
  return {st,rows,calls,open};
}

test("weekly context uses only measured days, respects cutoffs and opens the original evening",()=>{
  const {rows,calls,open}=fixture();
  const [sleep,energy,food]=rows("General health");
  assert.equal(sleep.mean,7.75);
  assert.equal(energy.mean,4);
  assert.equal(rows("Mental Health")[0].mean,2);
  assert.equal(food.done,1);
  assert.equal(food.deferred,1);
  open(sleep,1);
  assert.deepEqual(calls,["2026-12-29",{kind:"practice",id:"2026-12-29",phase:"vecer"},"praxe"]);
  assert.deepEqual(rows("General health",{week:"2026-12-29"}),[]);
  assert.deepEqual(rows("General health",{week:"2027-01-04"}),[]);
  assert.deepEqual(rows("Partnership"),[]);
  assert.equal(fixture({coll:{praxeStart:"2026-12-29"}}).rows("General health")[0].mean,8);
  assert.equal(rows("General health",{tmWbOf:(st,d)=>p.tmWbOf(st,d,{"2027-01-01":{sleepH:6}})})[0].items.length,3);
});

test("restored and renamed habits retain identity, deferred days never become performed days",()=>{
  const {rows,calls,open}=fixture({
    habitDefs:()=>[{...defs[2],name:"Custom"},{...defs[2],slot:13,practiceDefault:2}],
    getDay:d=>({h:{2:1,13:2},habitSlots:d===week?[2,13]:[2]})
  });
  const [art]=rows("Art");
  assert.deepEqual(art.items,[{date:week,value:2}]);
  assert.equal(art.done,0);
  assert.equal(art.deferred,1);
  open(art);
  assert.deepEqual(calls,[week,{kind:"practice",id:week,phase:"den"},"praxe"]);
  assert.deepEqual(rows("Life mission"),[]);
});

test("only completed personal sessions, not plans, rest or other people's training",()=>{
  const {rows,calls,open}=fixture({tvSessions:()=>[
    {date:week,id:"mine",state:"done"},{date:week,id:"another",state:"done",who:"client"},
    {date:week,id:"plan",state:"planned"},{date:week,id:"rest",state:"done",kind:"klid"},
    {date:week,id:"move",state:"done",kind:"mobilita"},
  ]});
  const [sessions,mobility,habit]=rows("Body");
  assert.deepEqual(sessions.items.map(i=>i.id),["mine"]);
  assert.equal(mobility.items[0].id,"move");
  assert.equal(habit.done,1);
  open(sessions);
  assert.deepEqual(calls,[{kind:"trainingSession",id:"mine"},"trenink"]);
  const bookings=[{id:"b",localDate:week,note:"secret"},{id:"future",localDate:"2027-01-03"}];
  const [lessons]=rows("Business",{bookings});
  assert.deepEqual(lessons.items,[{id:"b",date:week}]);
  open(lessons);
  assert.deepEqual(calls.slice(-2),[{kind:"completedBooking",id:"b"},"klienti"]);
  assert.deepEqual(rows("Business",{bookings,role:"client"}),[]);
});

test("finance distinguishes selected-week ledger entries and present-only snapshots",()=>{
  const {rows,calls,open}=fixture({coll:{
    income:[{date:week,amount:10.1,id:"a"},{date:today,amount:0.2,id:"b"}],
    expenses:[{date:"1. 1. 2027",id:"e",amount:23},{date:"2027-01-03",id:"f",amount:1}],
    bills:[{freq:"month",amount:100}],finCfg:{liquid:234,liquidAt:today}
  }});
  const [income,expenses,cash,plans]=rows("Finances");
  assert.deepEqual([income.total,expenses.total,cash.total,plans.total],[10.3,23,234,100]);
  assert.deepEqual(rows("Finances",{week:"2026-12-21"}),[]);
  assert.deepEqual(rows("Finances",{role:"client"}),[]);
  open(expenses);
  open(plans);
  assert.deepEqual(calls,[{kind:"expenses",id:"e"},"hospodareni",{kind:"financePlans"},"hospodareni"]);
});

test("hidden rooms do not read records and a stale link cannot reopen them",()=>{
  const {rows,open,calls,st}=fixture({tvSessions:()=>[]});
  const [habit]=rows("Art");
  st.landscapeRoomAvailable=()=>false;
  st.getDay=st.tvSessions=()=>assert.fail("hidden room was read");
  for (const name of ["Body","General health","Art","Business","Finances"]) assert.deepEqual(rows(name),[]);
  open(habit);
  assert.deepEqual(calls,[]);
});

test("bilingual landscape context does not call the booking hook from other rooms or client accounts",()=>{
  const mod={exports:{}};
  const code=ts.transpileModule(readFileSync(new URL("../src/shared/ui/landscapeSignals.jsx",import.meta.url),"utf8"),
    {compilerOptions:{jsx:ts.JsxEmit.React,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  vm.runInNewContext(code,{module:mod,exports:mod.exports,require:id=>{
    if(id==="react")return React;
    if(id.endsWith("practice.js"))return p;
    if(id.endsWith("landscapeSignals.js"))return model;
    if(id.endsWith("areaReviews.js"))return areas;
    throw Error(id);
  }});
  const {st}=fixture({caps:{practice:true,manageClients:true}});
  const render=(name,role,L)=>{
    const C=mod.exports.createLandscapeSignals({role,L,useT:()=>({t:{}}),useStore:()=>st,todayISO:()=>today,
      useLandscapeBookings:()=>assert.fail("private bookings were read")});
    return renderToStaticMarkup(React.createElement(C,{name,week,go:()=>{}}));
  };
  assert.match(render("General health","owner",cs=>cs),/7 h 45 min/);
  assert.match(render("Business","client",(_,en)=>en),/Business/);
  assert.match(render("Art","owner",cs=>cs),/1× provedeno · 1× odloženo/);
});
