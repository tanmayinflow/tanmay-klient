import test from "node:test";
import assert from "node:assert/strict";
import { practiceInsights } from "../src/shared/product/practiceInsights.js";

const date = i => new Date(Date.UTC(2026, 11, 24 + i)).toISOString().slice(0, 10);
const fixture = count => Array.from({length:count}, (_,i) => ({
  date:date(i), recorded:true,
  wb:{sleep:i%2 ? 8 : 6, energy:i%2 ? 5 : 2, well:i%2 ? 4 : 2, mood:i%2 ? 4 : 1},
  habits:["meditation","training","screens"].map((kind,slot) => ({kind,slot,value:i%2 ? 2 : 1})),
}));
const bySource = (rows, end, source) => practiceInsights(rows, end).find(c => c.source === source);

test("seven descriptive comparisons use only paired measurements, with next-day outcomes crossing New Year", () => {
  const rows = fixture(12);
  const before = JSON.stringify(rows);
  const get = source => bySource(rows,date(11),source);
  assert.equal(practiceInsights(rows, date(11)).length, 7);
  assert.equal(get("sleep").median, 7);
  assert.deepEqual(get("sleep").groups, [{count:6,mean:2},{count:6,mean:5}]);
  assert.deepEqual(get("well").groups, get("sleep").groups);
  assert.deepEqual(get("meditation").groups, [{count:6,mean:1},{count:6,mean:4}]);
  assert.deepEqual(get("training").groups, [{count:6,mean:5},{count:5,mean:2}]);
  assert.deepEqual(get("screens").groups, [{count:6,mean:8},{count:5,mean:6}]);
  assert.deepEqual(get("deferral").groups, [{count:6,mean:2},{count:6,mean:5}]);
  assert.deepEqual(get("training").pairs.find(p=>p.date==="2027-01-01"),
    {date:"2027-01-01",from:"2026-12-31",x:2,y:2});
  assert.equal(JSON.stringify(rows),before);
});

test("gaps are never bridged, and no future readings or duplicate dates inflate the 30-day window", () => {
  const rows = fixture(36).filter(r=>r.date!==date(10));
  rows.push({...rows[5]}, {date:"2027-01-32",wb:{sleep:4,energy:1}});
  const periods = practiceInsights(rows.reverse(),date(32));
  assert.equal(periods.length,7);
  for (const {pairs,lag} of periods) {
    assert.equal(pairs.length,29-lag);
    assert.equal(pairs.at(-1).date,date(3));
    assert.equal(pairs.at(-1).from,date(3-lag));
    assert.equal(pairs[0].date,date(32));
    assert.ok(pairs.every(p=>p.date!==date(10) && p.from!==date(10)));
  }
  assert.deepEqual(practiceInsights(rows,"2026-02-31"),[]);
});

test("unrecorded, renamed, duplicate and unset habits are not comparison groups", () => {
  const rows = fixture(16);
  rows[0].recorded = false;
  rows[1].habits[0].value = 0;
  rows[2].habits[0].kind = "";
  rows[3].habits.push({kind:"meditation",slot:17,value:2});
  const m = bySource(rows,date(15),"meditation");
  assert.equal(m.pairs.length,12);
  assert.ok(m.pairs.every(p=>p.date>=date(4)));
  assert.equal(bySource(rows,date(15),"deferral").pairs.length,14);
  assert.equal(bySource(rows,date(15),"sleep").pairs.length,16);
});

test("no suggestions on sparse, one-sided or invalid records, while zero hours is a valid sleep entry", () => {
  assert.deepEqual(practiceInsights(fixture(9),date(8)),[]);
  const rows = fixture(10);
  rows[0].wb.sleep = 0;
  assert.equal(bySource(rows,date(9),"sleep").pairs.at(-1).x,0);
  for (const x of [null,undefined," ",false,-1,25,Infinity]) {
    rows[0].wb.sleep = x;
    assert.equal(bySource(rows,date(9),"sleep"),undefined);
  }
  const same = fixture(24).map(r=>({...r,wb:{energy:4,sleep:8,mood:2,well:2},habits:[{kind:"training",value:1}]}));
  assert.deepEqual(practiceInsights(same,date(23)),[]);
});
