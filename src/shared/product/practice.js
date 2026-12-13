// GENERATED · SHARED PRODUCT CORE — do not edit inside an application repository.
// Canonical source: Work/web-application/Shared/product-core/product/practice.js
// Change it there, then run `npm run shared:sync` in the outer workspace.
// `npm run shared:check` fails the build when a mirror drifts from its hash.

// ----------------------------------------------------------------------
// PRAXE · den, návyky, obloha, otázky, tělo, prahy
// ----------------------------------------------------------------------
// Praxe existovala v obou domech dvakrát a rozešla se: klientská verze
// neznala tři znamení, týdenní podněty, prahy dne ani přehled praxe.
// Tohle je doména a chování — jeden kanonický zdroj. Vzhled zůstává
// v aplikaci; role rozhoduje o tom, co se z toho vykreslí.
//
// Bez DOMu a bez Reactu, aby se to dalo spustit v testu. Komponenty, které
// z toho žijí, jsou v ui/practice.jsx.

import { L, getLang } from "../lang/lang.js";

/** Prázdný den · devět slotů návyků. */
export const EMPTY_H = [0, 0, 0, 0, 0, 0, 0, 0, 0];

/* Datum je místní, ne UTC. Půlnoc v Praze je pořád tentýž den; kdyby se
   počítalo v UTC, večerní zápis by v létě spadl na zítřek. */
export function todayISO() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
export function shiftISO(iso, delta) { const [y, m, d] = iso.split("-").map(Number); const dt = new Date(y, m - 1, d); dt.setDate(dt.getDate() + delta); return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0"); }

// ----------------------------------------------------------------------
// REAL DATA (pulled from Notion)
// ----------------------------------------------------------------------
// Krajina mluví oběma jazyky — názvy oblastí jsou data, tohle je jejich český hlas.
export const AREA_CZ = {
  "Rest and play": "Odpočinek a hra",
  "Partnership": "Partnerství", "Art": "Umění", "Friendship": "Přátelství", "Financials": "Finance",
  "Brand building": "Budování značky", "Adventure": "Dobrodružství", "Soul": "Duše", "Family": "Rodina",
  "Mental halth": "Duševní zdraví", "Mental Health": "Duševní zdraví", "Health": "Zdraví", "Movement": "Pohyb",
  "holistic body control": "Tělo", "Body": "Tělo", "General health": "Zdraví", "Blood Family wellfear": "Rodina",
  "Brotherhood / Sisterhood": "Přátelství", "Financial freedom": "Finance", "Finances": "Finance",
  "Tanamy flow": "Podnikání", "Business": "Podnikání", "Adventure life": "Dobrodružství",
  "Soul embodyment": "Smysl a směr", "Life mission": "Smysl a směr", "Soul embodyment 📿🔥": "Smysl a směr",
};
export const AREA_EN = {
  "Odpočinek a hra": "Rest and play",
  "Brotherhood / Sisterhood": "Friendship", "Adventure life": "Adventure", "Financial freedom": "Finances",
  "Tanamy flow": "Business", "holistic body control": "Body", "Soul embodyment": "Life mission",
  "Blood Family wellfear": "Family", "General health": "Health", "Mental halth": "Mental health",
};
export const areaClean = (n) => String(n || "").replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "").trim();

export const areaLabel = (n) => {
  const M = getLang() === "cs" ? AREA_CZ : AREA_EN;
  const key = String(n || "").trim();
  const hit = M[key] != null ? M[key] : M[areaClean(key)];
  if (hit == null) return n;
  // emoji z původního jména si necháme za přeloženým názvem
  const emo = key.replace(areaClean(key), "").trim();
  return emo ? hit + " " + emo : hit;
};

// Krajiny života · jen jméno a znak. Hodnocení krajiny je hodnocení jednoho
// člověka: do sdíleného osiva nepatří, protože by se ukázalo každému novému
// klientovi jako jeho vlastní „poslední hodnocení". (Audit 2026-08-25: čtyři
// osobní známky tu ležely od importu a klientský Kompas je vypisoval.)
export const AREAS = [
  { name: "Body", icon: "💪🏼" },
  { name: "General health", icon: "🌿" },
  { name: "Mental Health", icon: "🫀" },
  { name: "Partnership", icon: "❤️‍🔥" },
  { name: "Blood Family wellfear", icon: "✨" },
  { name: "Friendship", icon: "✊🏼" },
  { name: "Finances", icon: "🌍" },
  { name: "Business", icon: "◈" },
  { name: "Adventure", icon: "🚐" },
  { name: "Art", icon: "🎸" },
  { name: "Life mission", icon: "🌊" },
  { name: "Rest and play", icon: "🌙" },
];

// Existing custom landscapes keep their own key, notes, goals and ratings.
export function isRestLandscape(name) {
  return ["odpočinek a hra","rest and play"].includes(areaClean(name).toLowerCase());
}
export function defaultLandscapes(removed,customs) {
  const hasRest = customs.some(a=>isRestLandscape(a.name)) || [...removed].some(isRestLandscape);
  return AREAS.filter(a=>!removed.has(a.name) && !(hasRest && a.name==="Rest and play"));
}

// výchozí praxe · bilingual defaults [icon, cz, en] — resolved at render via L,
// custom renames (with .name) always win; history binds to slots, never names
export const HABIT_DEFS=[["🌊","Ztišení a příprava","Settle and prepare"],["🌾","Podnikání","Business"],["🎸","Tvorba","Create"],["💪","Trénink","Training"],["💾","Čas bez obrazovek","Time away from screens"],["📚","Soustředěné studium","Focused study"],["📿","Jóga a mobilita","Yoga and mobility"],["🔥","Meditace","Meditation"],["🥑","Jíst s pozorností","Eat with attention"]];
export const HABIT_DEFAULTS = HABIT_DEFS.map(([icon, cz, en], i) => ({ slot: i, icon, cz, en }));

// A restored default has its own semantic identity. Its storage slot may be
// beyond 0..8 because old habit history must never acquire a new meaning.
const HABIT_DEFAULT_ICONS = ["water", "sprout", "guitar", "training", "phone-rest", "book", "lotus", "fire", "food"];
const habitRecord = value => value && typeof value === "object" && !Array.isArray(value);
const validHabitSlot = value => Number.isSafeInteger(value) && value >= 0 && value < 100000;

// Read projection of one renamed product default, shared by both homes. Match
// its semantic identity and exact previous labels, never its list position.
// A customized name wins; missing/deleted rows and recorded slots stay intact.
export function resolvePracticeHabitLabels(definitions) {
  if (!Array.isArray(definitions)) return definitions;
  let changed = false;
  const resolved = definitions.map(row => {
    if (!habitRecord(row) || !validHabitSlot(row.slot) || (row.practiceDefault ?? row.slot) !== 1) return row;
    const template = HABIT_DEFAULTS[1];
    const oldName = row.name === "Práce na značce" || row.name === "Brand work";
    const oldPair = row.cz === "Práce na značce" && row.en === "Brand work";
    const namedDefault = oldName && !row.cz && !row.en && row.icon === "🌾";
    // Editing a peer may persist its localized display name. Keep the renamed
    // default bilingual after that round trip, just like Client's resolver.
    const frozenCurrent = row.cz === template.cz && row.en === template.en &&
      (row.name === template.cz || row.name === template.en);
    if (!frozenCurrent && ((!oldPair && !namedDefault) || (row.name && !oldName))) return row;
    const next = { ...row, cz: template.cz, en: template.en };
    delete next.name;
    changed = true;
    return next;
  });
  return changed ? resolved : definitions;
}

function matchesHabitDefault(row, index) {
  const template = HABIT_DEFAULTS[index];
  return template && habitRecord(row) && (row.practiceDefault ?? row.slot) === index &&
    row.cz === template.cz && row.en === template.en && row.icon === template.icon &&
    (!row.name || row.name === template.cz || row.name === template.en) &&
    (!row.iconId || row.iconId === HABIT_DEFAULT_ICONS[index]);
}

// The inline editor receives localized display names. Do not turn the untouched
// restored defaults into fixed Czech/English custom names when editing a peer.
export function keepRestoredHabitTranslations(definitions) {
  return definitions.map(row => {
    const template = Number.isInteger(row?.practiceDefault) ? HABIT_DEFAULTS[row.practiceDefault] : null;
    if (!template || row.cz !== template.cz || row.en !== template.en ||
      (row.name !== template.cz && row.name !== template.en)) return row;
    const next = { ...row };
    delete next.name;
    return next;
  });
}

// Explicit user action only. Never call this as an automatic account migration.
// Reuse matching defaults, archive other definitions, and allocate beyond every
// recorded slot (including orphaned/deleted definitions and Main's old flow).
// Day records remain byte-for-byte intact. Repeating the action is a no-op.
export function restorePracticeHabitDefaults(collection, days = {}, historicalDays = [], date = todayISO()) {
  if (!habitRecord(collection)) return collection;
  const originalRows = Array.isArray(collection.habitDefs) ? collection.habitDefs : HABIT_DEFAULTS;
  const rows = resolvePracticeHabitLabels(originalRows);
  if (rows.some(row => !habitRecord(row) || !validHabitSlot(row.slot)) || new Set(rows.map(row => row.slot)).size !== rows.length) return collection;
  let lastSlot = Math.max(EMPTY_H.length - 1, ...rows.map(row => row.slot));
  for (const day of [...Object.values(days || {}), ...historicalDays]) {
    const h = day?.h;
    if (Array.isArray(h)) lastSlot = Math.max(lastSlot, h.length - 1);
    else if (habitRecord(h)) for (const key of Object.keys(h)) {
      if (/^(0|[1-9]\d*)$/.test(key)) lastSlot = Math.max(lastSlot, Number(key));
    }
  }
  if (!validHabitSlot(lastSlot + HABIT_DEFAULTS.length)) return collection;
  const selected = new Set();
  const active = HABIT_DEFAULTS.map((template, index) => {
    const matches = rows.filter(row => !selected.has(row) && matchesHabitDefault(row, index));
    const existing = matches.find(row => !row.archived) || matches[0];
    if (existing) {
      selected.add(existing);
      return existing.archived ? { ...existing, archived: false } : existing;
    }
    return { ...template, slot: ++lastSlot, practiceDefault: index, iconId: HABIT_DEFAULT_ICONS[index] };
  });
  const archived = rows.filter(row => !selected.has(row)).map(row => row.archived ? row : { ...row, archived: true });
  const next = [...active, ...archived];
  if (next.length === originalRows.length && next.every((row, index) => row === originalRows[index])) return collection;
  return withPracticeHabits(collection, next, date);
}

export function fmtCZ(iso) { const [y, m, d] = iso.split("-").map(Number); return d + ". " + m + ". " + y; }
export const tmNorm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export const DAY_STATUS_DEFS = [
  { key: "attention", cz: "Mimo kontakt", en: "Out of contact", stare: ["Odpojenost", "Disconnection"] },
  { key: "fulfilled", cz: "V kontaktu", en: "In contact", stare: ["Přítomnost", "Presence"] },
  { key: "wuwei", cz: "V souladu", en: "In accord", stare: ["Mistrovství", "Mastery"] },
];

// ---- NEBE NA PRAHU · the sky over Prague, computed locally -------------------
// "Listen to the wild" inside a room means at least knowing what the sky is
// doing. Moon phase from the synodic month, sunset from the standard solar
// equation (Ed Williams / NOAA). No API, no request — the sky is arithmetic.
export const SKY_LAT = 50.08, SKY_LON = 14.44; // Praha · the sky this practice lives under

export const moonPhaseOf = (iso) => {
  const dt = new Date(iso + "T12:00:00Z").getTime();
  const syn = 29.530588853;
  const ref = Date.UTC(2000, 0, 6, 18, 14); // a known new moon
  return ((((dt - ref) / 86400000) % syn + syn) % syn) / syn; // 0 nov · 0.5 úplněk
};

export const moonName = (ph) => {
  const i = Math.round(ph * 8) % 8;
  return L(
    ["nov", "dorůstající srpek", "první čtvrť", "dorůstající měsíc", "úplněk", "couvající měsíc", "poslední čtvrť", "ubývající srpek"][i],
    ["new moon", "waxing crescent", "first quarter", "waxing gibbous", "full moon", "waning gibbous", "last quarter", "waning crescent"][i]
  );
};

export const sunsetOf = (iso) => {
  const [Y, Mo, D] = iso.split("-").map(Number);
  const rad = Math.PI / 180;
  const day = Math.floor((Date.UTC(Y, Mo - 1, D) - Date.UTC(Y, 0, 0)) / 86400000);
  const lngHour = SKY_LON / 15;
  const tt = day + (18 - lngHour) / 24;
  const M = 0.9856 * tt - 3.289;
  let Ls = M + 1.916 * Math.sin(M * rad) + 0.020 * Math.sin(2 * M * rad) + 282.634;
  Ls = ((Ls % 360) + 360) % 360;
  let RA = Math.atan(0.91764 * Math.tan(Ls * rad)) / rad;
  RA = ((RA % 360) + 360) % 360;
  RA += Math.floor(Ls / 90) * 90 - Math.floor(RA / 90) * 90;
  RA /= 15;
  const sinDec = 0.39782 * Math.sin(Ls * rad);
  const cosDec = Math.cos(Math.asin(sinDec));
  const cosH = (Math.cos(90.833 * rad) - sinDec * Math.sin(SKY_LAT * rad)) / (cosDec * Math.cos(SKY_LAT * rad));
  if (cosH < -1 || cosH > 1) return "";
  const H = Math.acos(cosH) / rad / 15;
  const T = H + RA - 0.06571 * tt - 6.622;
  const UT = (((T - lngHour) % 24) + 24) % 24;
  return new Date(Date.UTC(Y, Mo - 1, D, 0, Math.round(UT * 60))).toLocaleTimeString(getLang() === "cs" ? "cs-CZ" : "en-GB", { timeZone: "Europe/Prague", hour: "2-digit", minute: "2-digit" });
};

export const PLAN_QS = [
  { key: "uznani", cz: "Co dnes stojí za uznání?", en: "What deserves acknowledgement today?",
    phCz: "Jedna věc, kterou nechceš přejít bez povšimnutí.", phEn: "One thing you don't want to pass over." },
  { key: "odnest", cz: "Co si chci z dneška odnést?", en: "What do I want to take from today?",
    phCz: "Co nechceš z dneška zapomenout?", phEn: "What don't you want to forget from today?" },
  { key: "next", cz: "Jaký je zítřejší první krok?", en: "What is tomorrow's first step?",
    phCz: "Jedna konkrétní věc, kterou zítra začneš.", phEn: "One concrete thing you will start tomorrow." },
];

// JÍT HLOUBĚJI · možnost pokračovat, ne další patro. Bez nápovědy pod polem —
// tyhle dvě otázky si nezaslouží pobízení.
export const PLAN_QS_HLOUBKA = [
  { key: "smer", cz: "Co dnes podpořilo směr, kterým chci žít?", en: "What supported the direction I want to live in today?" },
  { key: "odvraceni", cz: "Co mě dnes odvedlo od toho, co bylo důležité? Co bylo v tu chvíli potřeba?", en: "Where did I turn away from what mattered today? What did I need in that moment?" },
];

// DŘÍVĚJŠÍ OTÁZKY · nikdy se nesmažou a nikdy se nepřepíšou novou otázkou.
// Ukazují se jen u dnů, kde na ně někdo odpověděl.
export const PLAN_QS_STARE = [
  { key: "vision", cz: "Jaké moje dnešní kroky podpořily dlouhodobou vizi?", en: "What did I do today that moves me closer to my long-term vision?" },
  { key: "ease", cz: "Co dnes zůstalo stranou mé pozornosti? A dokážu tomu místu vyjít vstříc se soucitem?", en: "Where did I turn away today — and can I meet that place with compassion?" },
  { key: "proud", cz: "Co dnes ve mně vzbuzuje hrdost?", en: "What am I proud of?" },
  { key: "insights", cz: "Vhledy k zapamatování", en: "Insights to remember" },
];

// Deník · promptPick uses the Czech text as its key in both languages.
export const TM_PROMPTS = [
  { k: "casti", cz: "Která část mé osobnosti tento týden nejvíce řídila moje jednání?",
    en: "Which part of me had the most influence on how I acted this week?" },
  { k: "duvera", cz: "Co se snažím kontrolovat, protože se bojím důvěřovat?",
    en: "What am I trying to control because I’m afraid to trust?" },
  { k: "pravda", cz: "Jakou pravdu o sobě už znám, ale stále podle ní nežiji?",
    en: "What truth about myself do I already know but still struggle to live by?" },
  { k: "disciplina", cz: "Kde zaměňuji disciplínu za strach ze selhání?",
    en: "Where am I confusing discipline with fear of failure?" },
  { k: "potreby", cz: "Kterou svou potřebu se snažím uspokojit prostřednictvím výkonu?",
    en: "What need am I trying to meet through achievement?" },
  { k: "svoboda", cz: "Jak by vypadal můj život, kdybych nemusel nikomu nic dokazovat?",
    en: "What would my life look like if I had nothing to prove to anyone?" },
  { k: "smer", cz: "Co ode mě v této fázi života žádá svět?",
    en: "What is the world asking of me at this point in my life?" },
];

export const TM_PROMPT_OKRUH = {
  casti: { cz: "Části osobnosti", en: "Parts of myself" },
  duvera: { cz: "Důvěra", en: "Trust" },
  pravda: { cz: "Pravda", en: "Truth" },
  disciplina: { cz: "Disciplína", en: "Discipline" },
  potreby: { cz: "Potřeby", en: "Needs" },
  svoboda: { cz: "Svoboda", en: "Freedom" },
  smer: { cz: "Směr", en: "Direction" },
  telo: { cz: "Tělo", en: "The body" },
};

// The Thursday of a Monday–Sunday week always belongs to its ISO week-year.
function weekThursday(iso) {
  const p = String(iso || "").split("-");
  const d = new Date(Date.UTC(+p[0] || 2020, (+p[1] || 1) - 1, +p[2] || 1));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  return d;
}

function weekNumber(thursday) {
  const y0 = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  return Math.ceil(((thursday - y0) / 86400000 + 1) / 7);
}

export function tmIsoWeek(iso) {
  return weekNumber(weekThursday(iso));
}

// Keep the stored key format for manually picked and hidden prompts.
export function tmJournalWeek(iso) {
  const thursday = weekThursday(iso);
  return thursday.getUTCFullYear() + "T" + weekNumber(thursday);
}

// The first question starts in the week of 7 December 2026. A continuous
// count prevents skipped or repeated questions at each January boundary.
const firstPromptThursday = Date.UTC(2026, 11, 10);
export function tmPromptFor(iso, shift = 0) {
  const weeks = (weekThursday(iso) - firstPromptThursday) / 604800000;
  const i = (weeks + (Number.isInteger(shift) ? shift : 0)) % TM_PROMPTS.length;
  return TM_PROMPTS[(i + TM_PROMPTS.length) % TM_PROMPTS.length];
}

// Práh dne podle hodiny a skutečného západu slunce nad Prahou (sunsetOf) —
// den se čte po částech, ne celý najednou. Noc uzavírá týž den, patří k večeru.
// Vrací VÝHRADNĚ ta tři jména, která karta dne umí vykreslit. Dřív vracela
// čtyři — "noc" a "poledne" navíc — a "poledne" se nerovnalo žádné sekci:
// od jedenácté do západu mínus 90 minut byla karta prázdná a nesvítila ani
// jedna záložka. Noc patří k témuž dni, tedy k večeru; poledne je den.
// Kdyby sem někdy přibyl čtvrtý práh, musí přibýt i sekce a záložka —
// jinak se tahle díra otevře znovu.
export const TM_PRAHY = ["rano", "den", "vecer"];

export const tmPrahKlic = () => {
  const now = new Date();
  const m = now.getHours() * 60 + now.getMinutes();
  const su = /^(\d{1,2})\D(\d{2})/.exec(sunsetOf(todayISO()) || "");
  const zapad = su ? Number(su[1]) * 60 + Number(su[2]) : 20 * 60;
  if (m < 5 * 60) return "vecer";        // po půlnoci se uzavírá týž den
  if (m < 11 * 60) return "rano";
  if (m < zapad - 90) return "den";
  return "vecer";
};

// Co v tenhle den nese ten který práh · pro tečky u záložek
export const tmPrahMa = (day, klic) => {
  if (!day) return false;
  const p = day.plan || {};
  if (klic === "rano") return !!(p.iam && String(p.iam).trim());
  if (klic === "den") return (day.tasks || []).length > 0 || Object.keys(day.sched || {}).length > 0;
  if (klic === "vecer") return !!(day.s || day.wb || ["vision", "ease", "proud", "insights", "next"].some((k) => p[k] && String(p[k]).trim()));
  return false;
};

// A deliberate deferral (2) earns the same credit as completion (1).
// The original marks remain available for the daily view and the matrix.
const kept = mark => mark === 1 || mark === 2;
export const practiceDayHeld = day => day?.n > 0 && day.c === day.n;
const activeSlots = defs => [...new Set((defs || HABIT_DEFAULTS)
  .filter(row => row && !row.archived && validHabitSlot(row.slot)).map(row => row.slot))];

// A boundary keeps the last plan in force BEFORE the date of the edit.
// The first change of each local day wins. No day records are migrated.
export function withPracticeHabits(coll, habitDefs, date = todayISO()) {
  const next = { ...coll, habitDefs };
  if (Object.hasOwn(coll.habitSlotsBefore || {}, date)) return next;
  const before = activeSlots(coll.habitDefs);
  const after = new Set(activeSlots(habitDefs));
  if (after.size === before.length && before.every(slot => after.has(slot))) return next;
  return { ...next, habitSlotsBefore: { ...coll.habitSlotsBefore, [date]: before } };
}

export function practiceHabitDay(date, h, coll) {
  const history = coll.habitSlotsBefore || {};
  const change = Object.keys(history).filter(key => key > date && Array.isArray(history[key])).sort()[0];
  const habitSlots = change ? history[change] : activeSlots(coll.habitDefs);
  const n = habitSlots.length;
  let c = 0, r = 0;
  for (const slot of habitSlots) {
    if (kept(h[slot])) c++;
    if (h[slot] === 2) r++;
  }
  return { habitSlots, c, r, n, p: n ? Math.round(100 * c / n) : 0 };
}

export function tmPraxeDny(st, flowBy, end = todayISO()) {
  const dates = new Set([...Object.keys(flowBy || {}), ...Object.keys(st.edits || {})]);
  const out = [];
  for (const d of dates) {
    if (d > end || !/^\d{4}-\d{2}-\d{2}$/.test(d) || shiftISO(d, 0) !== d || !st.has(d)) continue;
    const day = st.getDay(d);
    if (day.c > 0) out.push(day);
  }
  return out.sort((a, b) => a.d.localeCompare(b.d));
}

export function practiceWindow(days, end, size) {
  const byDate = new Map(days.map(day => [day.d, day]));
  return Array.from({ length: size }, (_, i) => byDate.get(shiftISO(end, i + 1 - size)));
}

export function tmHabitStats(dny, sloty, end = todayISO()) {
  const days = dny.length;
  const splneno = dny.reduce((a, e) => a + (e.c || 0), 0);
  const zeVsech = dny.reduce((a, e) => a + (e.n || 0), 0);
  const avg = zeVsech ? Math.round((splneno / zeVsech) * 100) : 0;
  const full = practiceDayHeld;
  const perfect = dny.filter(full).length;
  // Today may still be in progress. A missing or unfinished past day breaks the run.
  const currentRun = matches => {
    let i = days - 1, expected = end, count = 0;
    if (dny[i]?.d !== end || !matches(dny[i])) {
      if (dny[i]?.d === end) i--;
      expected = shiftISO(end, -1);
    }
    while (i >= 0 && dny[i].d === expected && matches(dny[i])) {
      count++;
      i--;
      expected = shiftISO(expected, -1);
    }
    return count;
  };
  const totals = {}, streaks = {};
  for (const slot of sloty || []) {
    const matches = day => kept(day.h?.[slot]) && (!day.habitSlots || day.habitSlots.includes(slot));
    totals[slot] = dny.filter(matches).length;
    streaks[slot] = currentRun(matches);
  }
  return { days, avg, perfect, perfectStreak: currentRun(full), totals, streaks };
}

/** Tělo · čtení dne z archivu i ze zápisů. `detailsBy` je archiv, může být prázdný. */
export const tmWbOf = (st, d, detailsBy) => {
  if (st.coll?.praxeStart && d < st.coll.praxeStart) return null;
  const archiv = detailsBy || {};
  const e = (st.edits[d] || {}).wb || null;
  const a = archiv[d] || null;
  if (!e && !a) return null;
  const g = (k, ak, dflt) => (e && e[k] != null ? e[k] : (a && a[ak] != null ? a[ak] : dflt));
  return {
    sleep: g("sleep", "sleepH", null),
    mood: g("mood", "mood", 0),
    energy: g("energy", "energy", 0),
    well: e && e.well != null ? e.well : (a && a.well != null ? Math.round(a.well) : 0),
    theme: g("theme", "note", ""),
    grat: g("grat", "grat", false),
    bodhi: g("bodhi", "bodhi", false),
    wild: g("wild", "wild", false),
  };
};

export const tmWbDates = (st, detailsBy) => Array.from(new Set([
  ...Object.keys(detailsBy || {}),
  ...Object.keys(st.edits).filter((d) => st.edits[d] && st.edits[d].wb),
])).filter(d => !st.coll?.praxeStart || d >= st.coll.praxeStart).sort().reverse();

/** Tři pečetě. Kresby si dodá aplikace; uložené klíče zůstávají stejné. */
export function makeWbZnameni(icons) {
  return [
    { k: "grat", Ic: icons.TmWbMiska, cz: "Přijímám", en: "I accept",
      pCz: "Dobré i těžké beru jako učitele. Kultivuji vděčnost.", pEn: "I take both the good and the difficult as teachers. I cultivate gratitude." },
    { k: "bodhi", Ic: icons.TmWbDiamant, cz: "Probouzím", en: "I awaken",
      pCz: "Srdce, které nikoho nevynechá. Mým záměrem je soucit.", pEn: "A heart that leaves no one out. Compassion is my intention." },
    { k: "wild", Ic: icons.TmWbKruh, cz: "Konám", en: "I act",
      pCz: "Ze záměru se dnes stal skutek. Mysl přešla v čin.", pEn: "Today, intention became a deed. Thought turned into action." },
  ];
}

/** Statistiky praxe jako hook. React i úložiště si dodá aplikace. */
export function createPracticeStats({ React, useStore, flowBy }) {
  return function usePraxeStats() {
    const st = useStore();
    // Update an open overview at local midnight and when a suspended tab wakes.
    const [end, setEnd] = React.useState(todayISO);
    React.useEffect(() => {
      let timer;
      const refresh = () => {
        clearTimeout(timer);
        setEnd(todayISO());
        const midnight = new Date();
        midnight.setHours(24, 0, 0, 0);
        timer = setTimeout(refresh, Math.max(1, midnight.getTime() - Date.now()));
      };
      refresh();
      document.addEventListener("visibilitychange", refresh);
      return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", refresh); };
    }, []);
    return React.useMemo(() => {
      const sloty = st.activeHabits().map((x) => x.slot);
      const dny = tmPraxeDny(st, flowBy, end);
      return { dny, sloty, end, ...tmHabitStats(dny, sloty, end) };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [st.edits, st.coll, end]);
  };
}
