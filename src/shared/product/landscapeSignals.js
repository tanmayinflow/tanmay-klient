import { HABIT_DEFAULTS, shiftISO } from "./practice.js";
import { bodyChartRuns } from "./practiceReview.js";
import { areaReviewWeek } from "./areaReviews.js";
import { financeDate, financeAmount } from "./financeFlow.js";
import { financeObligations } from "./financeAdvanced.js";

// Selected records from the current account only. This projection stays in
// memory: nothing is copied to the landscape, its rating or any shared feed.
const practiceFor = new Map([
  ["Body", { habits:[3,6] }],
  ["General health", { habits:[8], metrics:["sleep","energy"] }],
  ["Mental Health", { habits:[7,4,0], metrics:["mood"] }],
  ["Business", { habits:[1] }],
  ["Art", { habits:[2] }],
  ["Life mission", { habits:[7,5] }],
]);

const array = value => Array.isArray(value) ? value : [];
const usableId = id => typeof id === "string" && id.trim().length > 0;
const byDay = (a,b) => a.date.localeCompare(b.date);
const allowed = (st,role,room,cap) => st.landscapeRoomAvailable?.(room) !== false &&
  (role === "owner" ? st.caps?.[cap] !== false : role === "client" && st.caps?.[cap] === true);

export function canShowLandscapeBookings(st,role) {
  return role === "owner" && allowed(st,role,"klienti","manageClients");
}

// A restored default can occupy another slot. A renamed or recycled slot
// does not prove that the habit still means the same thing.
function matches(def, index) {
  const ref = HABIT_DEFAULTS[index];
  if (!Number.isSafeInteger(def?.slot) || def.slot < 0 || (def.practiceDefault ?? def.slot) !== index) return false;
  if (def.cz && def.cz !== ref.cz || def.en && def.en !== ref.en) return false;
  return def.name ? def.name === ref.cz || def.name === ref.en : def.cz === ref.cz && def.en === ref.en;
}

function fromPractice(st, dates, selection, tmWbOf) {
  const rows = dates.filter(date=>!st.coll?.praxeStart || date>=st.coll.praxeStart).map(date=>{
    const day = st.getDay?.(date);
    return {date,day,wb:selection.metrics && tmWbOf ? tmWbOf(st,date) : day?.wb};
  });
  const result = [];
  for (const id of selection.metrics || []) {
    const items = bodyChartRuns(rows,id).flat().map(([i,value])=>({date:rows[i].date,value}));
    if (items.length) result.push({id,items,mean:items.reduce((sum,item)=>sum+item.value,0)/items.length});
  }
  const defs = array(st.habitDefs?.());
  for (const index of selection.habits) {
    const slots = defs.filter(def=>matches(def,index)).map(def=>def.slot);
    const items = [];
    for (const {date,day} of rows) {
      if (!day || st.has?.(date) === false) continue;
      const seen = slots.filter(slot=>array(day.habitSlots).includes(slot)).map(slot=>day.h?.[slot]);
      const value = seen.includes(1) ? 1 : seen.includes(2) ? 2 : 0;
      if (value) items.push({date,value});
    }
    const done = items.filter(item=>item.value===1).length;
    if (items.length) result.push({id:"habit"+index,habit:index,items,done,deferred:items.length-done});
  }
  return result;
}

function fromLedger(st, dates) {
  return ["income","expenses"].flatMap(id=>{
    const items = [];
    for (const entry of array(st.coll?.[id])) {
      if (!usableId(entry?.id)) continue;
      const date = financeDate(entry.date);
      if (!dates.includes(date)) continue;
      const value = financeAmount(entry.amount);
      if (value === null) continue;
      items.push({id:entry.id,date,value});
    }
    const total = items.reduce((sum,item)=>sum+Math.round(item.value*100),0)/100;
    return items.length ? [{id,items:items.sort(byDay),total}] : [];
  });
}

// A balance is a present-day snapshot, never a reconstructed weekly history.
function currentPlans(coll,today,defaults) {
  const rows = [];
  const cfg = coll?.finCfg || {};
  const cash = financeAmount(cfg.liquid);
  const recorded = financeDate(cfg.liquidAt);
  if (cash!==null && (!recorded || recorded<=today)) {
    rows.push({id:"liquid",items:[{date:recorded}],total:cash,plan:true});
  }
  const bills = array(coll?.bills).filter(Boolean);
  const debts = array(coll?.debts).filter(Boolean);
  const totals = financeObligations({bills,debts,finCfg:cfg},today,defaults);
  if (totals.zavazky>0 && (totals.nastaveno || totals.splatky>0 ||
      bills.some(b=>b.freq==="month" && financeAmount(b.amount)>0))) {
    rows.push({id:"commitments",items:[{}],total:totals.zavazky,plan:true});
  }
  return rows;
}

export function landscapeSignals({name,week,today,st,role,tmWbOf,bookings,financeTaxDefaults}) {
  if (!week || areaReviewWeek(week)!==week || !areaReviewWeek(today) || week>today || !st) return [];
  const dates = Array.from({length:7},(_,i)=>shiftISO(week,i)).filter(date=>date<=today);
  const result = [];
  if (name==="Finances" && allowed(st,role,"hospodareni","manageFinances")) {
    return [...fromLedger(st,dates), ...(dates.includes(today)
      ? currentPlans(st.coll,today,role==="owner" ? financeTaxDefaults : undefined) : [])];
  }
  if (name==="Body" && allowed(st,role,"trenink","training") && st.caps?.viewTrainingResults !== false) {
    const sessions = array(st.tvSessions?.()).filter(s=>usableId(s?.id) && !s.who && s.state==="done" && dates.includes(s.date));
    for (const kind of ["trenink","mobilita"]) {
      const items = sessions.filter(s=>(s.kind || "trenink")===kind)
        .map(({date,id,cz,en})=>({date,id,cz,en})).sort(byDay);
      if (items.length) result.push({id:kind,items});
    }
  }
  if (name==="Business" && canShowLandscapeBookings(st,role)) {
    const items = array(bookings).filter(b=>usableId(b?.id) && dates.includes(b.localDate))
      .map(({id,localDate})=>({id,date:localDate})).sort(byDay);
    if (items.length) result.push({id:"lessons",items});
  }
  if (practiceFor.has(name) && allowed(st,role,"praxe","practice")) {
    result.push(...fromPractice(st,dates,practiceFor.get(name),tmWbOf));
  }
  return result;
}

export function openLandscapeSignal(st,go,role,row,item) {
  if (typeof go!=="function" || !st.setOpenTarget || !row.items.includes(item)) return;
  let target, room;
  if (row.id==="lessons") {
    if (!canShowLandscapeBookings(st,role)) return;
    room="klienti";
    target={kind:"completedBooking",id:item.id};
  } else if (row.id==="income" || row.id==="expenses" || row.plan) {
    if (!allowed(st,role,"hospodareni","manageFinances")) return;
    room="hospodareni";
    target=row.plan ? {kind:"financePlans"} : {kind:row.id,id:item.id};
  } else if (row.id==="trenink" || row.id==="mobilita") {
    if (!allowed(st,role,"trenink","training") || st.caps?.viewTrainingResults===false) return;
    room="trenink";
    target={kind:"trainingSession",id:item.id};
  } else {
    if (!allowed(st,role,"praxe","practice") || !st.setSelDate) return;
    room="praxe";
    st.setSelDate(item.date);
    target={kind:"practice",id:item.date,phase:row.habit===undefined ? "vecer" : "den"};
  }
  st.setOpenTarget(target);
  go(room);
}
