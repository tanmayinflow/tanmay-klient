import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as trends from "../src/shared/product/practiceTrends.js";

const end = "2027-01-02";
const rows = [
  { date:"2026-10-04", wb:{ energy:5 } },
  { date:"2026-10-05", wb:{ energy:3, wild:true } },
  { date:"2026-12-03", wb:{ energy:1, bodhi:true } },
  { date:"2026-12-04", wb:{ sleep:0, energy:4, well:3, mood:0, grat:true }, recorded:true, day:{ c:9,r:1,n:9 } },
  { date:"2026-12-05", wb:{ sleep:null, energy:0, well:"4", mood:"" }, answers:[{key:"lesson",text:"A"}], recorded:false, day:{c:0,n:9} },
  { date:"2026-12-06", wb:{ sleep:8, energy:2, well:7, mood:5 }, recorded:true, day:{c:1,n:2} },
  { date:"2027-01-03", wb:{ energy:2, wild:true } },
];

test("30/90 days use exact inclusive calendar bounds and preserve gaps across the new year",()=>{
  const {days,series,seals,reviews} = trends.practiceTrends(rows,end);
  assert.equal(days.length,30);
  assert.equal(days[0].date,"2026-12-04");
  assert.equal(days.at(-1).date,end);
  assert.deepEqual(series.energy.runs,[[[0,4]],[[2,2]]]);
  assert.deepEqual(series.well.runs,[[[0,3],[1,4]]]);
  assert.equal(series.sleep.average,4);
  assert.equal(series.sleep.count,2);
  assert.equal(series.mood.count,1);
  assert.equal(series.mood.average,5);
  assert.deepEqual(seals,{grat:1,bodhi:0,wild:0});
  assert.equal(reviews,1);
  const earlier = trends.practiceTrends(rows,end,90);
  assert.equal(earlier.days[0].date,"2026-10-05");
  assert.equal(earlier.series.energy.count,4);
  assert.equal(earlier.series.energy.average,2.5);
  assert.deepEqual(earlier.seals,{grat:1,bodhi:1,wild:1});
});

test("the habits trend includes deliberate deferrals and weights each recorded day's own plan",()=>{
  const {series:{habits}}=trends.practiceTrends(rows,end);
  assert.equal(habits.count,2);
  assert.deepEqual(habits.values.slice(0,4),[100,null,50,null]);
  assert.equal(habits.average,91);
  const empty=trends.practiceTrends([],end,90);
  for (const item of Object.values(empty.series)) {
    assert.equal(item.average,null);
    assert.equal(item.count,0);
    assert.deepEqual(item.values,Array(90).fill(null));
  }
});

const source=readFileSync(new URL("../src/shared/ui/practiceTrends.jsx",import.meta.url),"utf8");
const code=ts.transpileModule(source,{compilerOptions:{
  jsx:ts.JsxEmit.React, target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS, esModuleInterop:true,
}}).outputText;
const mod={exports:{}};
vm.runInNewContext(code,{module:mod,exports:mod.exports,require:id=>id==="react" ? React : trends});
const {PracticeTrends}=mod.exports;

function* controls(el) {
  if (Array.isArray(el)) { for (const item of el) yield* controls(item); return; }
  if (!el?.props) return;
  if (["input","button"].includes(el.type)) yield el.props;
  yield* controls(el.props.children);
}

test("dates remain selectable by chart and keyboard across both windows and open the correct day",()=>{
  const opened=[];
  let round=0;
  function Scene(){
    const ui=PracticeTrends({ rows, end, t:{text:"#222",textSec:"#444",borderSoft:"#ccc"}, L:(_cs,en)=>en, onPick:iso=>opened.push(iso) });
    const all=[...controls(ui)],slider=all.find(p=>p.type==="range");
    const open=all.at(-1);
    if (round===0) {
      assert.equal(slider.max,29);
      all[1].onClick();
    } else if (round===1) {
      assert.equal(slider.max,89);
      slider.onChange({target:{ value:"0" }});
    } else if (round===2) {
      open.onClick();
      all[0].onClick();
    } else if (round===3) {
      assert.equal(slider.value,29);
      const chart=all.find(p=>p["aria-label"]?.includes("Habits"));
      chart.onClick({detail:1,clientX:25,currentTarget:{getBoundingClientRect:()=>({width:300,left:0})}});
    } else if (round===4) {
      open.onClick();
    }
    round++;
    return ui;
  }
  const html=renderToStaticMarkup(React.createElement(Scene));
  assert.deepEqual(opened,["2026-10-05","2026-12-06"]);
  assert.match(html,/Over time/);
  assert.match(html,/91 %/);
  assert.doesNotMatch(html,/NaN|undefined/);
});

test("opening a trend cannot jump behind a fresh practice start",()=>{
  const opened=[];
  const fresh=[{date:end,wb:{energy:4}},...Array.from({length:29},(_,i)=>({date:new Date(Date.parse(end+"T12:00:00Z")-86400000*(i+1)).toISOString().slice(0,10),hidden:true}))];
  function Scene(){
    const ui=PracticeTrends({rows:fresh,end,t:{},L:cs=>cs,onPick:date=>opened.push(date)});
    const all=[...controls(ui)];
    assert.equal(all.find(p=>p.type==="range").min,29);
    all.at(-1).onClick();
    return ui;
  }
  renderToStaticMarkup(React.createElement(Scene));
  assert.deepEqual(opened,[end]);
});
