import { HABIT_DEFAULTS, shiftISO, tmHabitStats, practiceDayHeld } from "./practice.js";
import { areaReviewWeek } from "./areaReviews.js";

const kinds = { 3:"training", 4:"screens", 7:"meditation" };

// A restored default may have a new slot. A newly named custom habit in an
// old slot cannot stand in for training, meditation or time off screens.
export function practiceKind(def) {
  const id = def?.practiceDefault ?? def?.slot;
  const source = HABIT_DEFAULTS[id];
  if (!source || !kinds[id]) return "";
  const matches = text => text === source.cz || text === source.en;
  if (def.name && !matches(def.name)) return "";
  if (def.cz && def.cz !== source.cz || def.en && def.en !== source.en) return "";
  return matches(def.name) || (def.cz === source.cz && def.en === source.en) ? kinds[id] : "";
}

export function overviewPeriod(selected, today) {
  const day = selected && selected <= today && areaReviewWeek(selected) ? selected : today;
  const start = areaReviewWeek(day);
  const sunday = shiftISO(start,6);
  return { day, start, sunday, end:sunday < today ? sunday : today };
}

export function overviewRows(st, end, definitions, questions, wbOf, plain) {
  const bySlot = new Map(definitions.map(def => [def.slot,{slot:def.slot,name:def.name,icon:def.icon,iconId:def.iconId,kind:practiceKind(def)}]));
  return Array.from({length:90},(_,i)=>{
    const date=shiftISO(end,i-89);
    const hidden=!!st.coll?.praxeStart && date<st.coll.praxeStart;
    const day=hidden ? {d:date,habitSlots:[],n:0,c:0} : st.getDay(date);
    const wb=hidden ? null : wbOf(st,date);
    const recorded=!hidden && day.c>0 && st.has(date);
    const habits=(day.habitSlots || []).map(slot=>({
      ...(bySlot.get(slot) || {slot,kind:"",name:""}),
      value:recorded ? day.h?.[slot] || 0 : 0,
    }));
    const answers=questions.flatMap(({key})=>{
      const value=day.plan?.[key];
      const text=value ? plain(value).trim() : "";
      return text ? [{key,text}] : [];
    });
    return {date,day,recorded,wb,habits,answers,hidden};
  });
}

export function overviewWeek(dny, rows, {start,end}, today) {
  const visible = rows.filter(r=>r.date>=start && r.date<=end);
  const kept = visible.filter(r=>r.recorded).map(r=>r.day);
  const slots = new Map();
  for (const row of visible) for (const habit of row.habits) {
    if (!slots.has(habit.slot)) slots.set(habit.slot,{...habit,done:0,deferred:0});
    const tally=slots.get(habit.slot);
    if (habit.value===1) tally.done++;
    if (habit.value===2) tally.deferred++;
  }
  const recent = dny.filter(d=>d.d<=end);
  // Only an open today gets a grace period. A finished Sunday counts as it is.
  const history=tmHabitStats(recent,[...slots.keys()],end);
  const last=kept.at(-1);
  const complete=last?.d===end && practiceDayHeld(last);
  const stats=tmHabitStats(kept,[],end);
  const habits=[...slots.values()].map(h=>{
    const counted=last?.d===end && last.habitSlots?.includes(h.slot) && [1,2].includes(last.h?.[h.slot]);
    return {...h,streak:end===today || counted ? history.streaks[h.slot] || 0 : 0};
  });
  return { ...stats, possible:visible.filter(row=>!row.hidden).length,
    perfectStreak:end===today || complete ? history.perfectStreak : 0, habits, visible };
}
