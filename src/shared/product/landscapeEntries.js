import { areaReviewWeekEnd } from "./areaReviews.js";
import { personalNotebookRoom, validPersonalDate } from "./personalRooms.js";

// Only stable personal IDs live in areaMeta. No note, event title, copied
// date, or source text is added to a review, goal, or shared projection.
const rooms = { journal:"denik", notebook:"zapisnik", allDay:"praxe", timed:"praxe" };
const list = value => Array.isArray(value) ? value : [];
const text = value => typeof value === "string" ? value : "";
const iso = value => validPersonalDate(text(value)) ? value : "";
const normalize = value => text(value).normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().trim();
const supported = row => typeof row?.kind === "string" && Object.hasOwn(rooms,row.kind) && text(row.id).trim();
const active = row => row && text(row.id).trim() && !row.deleted && !row.deletedAt && !row.trashed;
export const entryRefKey = row => row.kind + ":" + row.id;

export function landscapeEntryRooms(st) {
  const available = (kind, capability) => st.caps?.[capability] !== false &&
    st.landscapeRoomAvailable?.(rooms[kind]) !== false;
  const calendar = available("timed","practice") && typeof st.setSelDate === "function";
  return {
    journal: st.journalAvailable !== false && available("journal","journal"),
    notebook: st.notebookAvailable !== false && available("notebook","notebook"),
    allDay: calendar, timed: calendar,
  };
}

export function changeEntryRefs(previous, target, link) {
  const refs = new Map();
  for (const row of list(previous)) {
    if (supported(row)) refs.set(entryRefKey(row), { kind:row.kind, id:row.id });
  }
  if (supported(target)) {
    if (link) refs.set(entryRefKey(target), { kind:target.kind, id:target.id });
    else refs.delete(entryRefKey(target));
  }
  return [...refs.values()];
}

// Called only when the user expands related entries. Calendar segments
// spanning midnight keep a single link, preferring the selected week.
export function landscapeEntries(st, name, week) {
  const visible = landscapeEntryRooms(st);
  const coll = st.coll || {}, end = areaReviewWeekEnd(week);
  const inWeek = date => !!week && !!end && week <= date && date <= end;
  const byKey = new Map();
  const add = row => {
    const key = entryRefKey(row);
    if (!byKey.has(key)) byKey.set(key, row);
    else if (row.kind !== "timed") byKey.set(key, null); // ambiguous ID
    else if (inWeek(row.date) && !inWeek(byKey.get(key).date)) byKey.set(key, row);
  };
  for (const kind of ["journal","notebook"]) {
    if (!visible[kind]) continue;
    for (const entry of list(coll[kind])) {
      if (!active(entry) || entry.notebookDraft || entry.journalDraft) continue;
      if (kind === "notebook" && personalNotebookRoom(entry,true) !== "zapisnik") continue;
      const tags = list(entry.tags).length ? entry.tags : [entry.tag];
      add({kind, id:entry.id, date:iso(entry.date), title:text(entry.title).trim(),
        tags:tags.filter(tag => typeof tag === "string"), source:entry});
    }
  }
  if (visible.allDay) {
    const start = iso(coll.praxeStart);
    for (const event of list(coll.calendarAllDay)) {
      if (!active(event) || !iso(event.start) || !iso(event.end) || event.end <= event.start || event.start < start) continue;
      add({kind:"allDay",id:event.id,date:event.start,title:text(event.title).trim()});
    }
    const edits = st.edits || {};
    for (const date of Object.keys(edits).sort()) {
      if (!iso(date) || date < start) continue;
      for (const event of list(edits[date]?.calendarTimed)) {
        if (!active(event)) continue;
        add({kind:"timed",id:event.id,date,title:text(event.title).trim(),time:text(event.time)});
      }
    }
  }
  const refs = changeEntryRefs(st.areaMetaOf?.(name)?.entryRefs).filter(ref => visible[ref.kind]);
  const keys = new Set(refs.map(entryRefKey));
  const recent = (a,b) => Number(inWeek(b.date)) - Number(inWeek(a.date)) || b.date.localeCompare(a.date);
  const linked = refs.map(ref => byKey.get(entryRefKey(ref)) || {...ref, date:"", unavailable:true}).sort(recent);
  const choices = [...byKey.values()].filter(row => row && !keys.has(entryRefKey(row))).sort(recent);
  const tag = name === "Art" ? "Umění" : name === "Life mission" ? "Vhledy" : null;
  const suggestions = tag ? choices.filter(row => row.kind === "notebook" && inWeek(row.date) && row.tags.includes(tag)).slice(0,3) : [];
  return { linked, choices, suggestions };
}

export function findLandscapeEntries(choices, query, filter) {
  const needle = normalize(query);
  return choices.filter(row => {
    if (filter && rooms[row.kind] !== filter) return false;
    if (!needle) return true;
    const date = row.date ? row.date.split("-").reverse().map(Number).join(".") : "";
    return [row.title,row.date,date,row.time,...list(row.tags),row.source?.text].some(value => normalize(value).includes(needle));
  });
}

export function openLandscapeEntry(st,go,row) {
  if (!supported(row) || row.unavailable || !landscapeEntryRooms(st)[row.kind] ||
    typeof go !== "function" || typeof st.setOpenTarget !== "function") return false;
  const page = rooms[row.kind];
  if (page === "praxe") {
    if (!iso(row.date) || row.date < iso(st.coll?.praxeStart)) return false;
    st.setSelDate(row.date);
    st.setOpenTarget({kind:"practice",id:row.date,phase:"den",schedule:row.kind === "timed"});
  } else st.setOpenTarget({kind:row.kind,id:row.id});
  go(page);
  return true;
}
