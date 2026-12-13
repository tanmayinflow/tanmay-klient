import {
  areaImportanceDue, areaReviewDraft, areaReviewFor, areaReviewWeek,
  canSaveAreaReview, saveLandscapeWeek,
} from "./areaReviews.js";

// A suggestion in the new landscape form only. Never seed a new area.
const rest = ["Kdy jsem si dovolil něco dělat bez potřeby čehokoliv dosáhnout?", "When did I let myself do something without needing to achieve anything?"];
const prompts = new Map([
  ["Body", ["Dokázal jsem naslouchat svému tělu i ve chvílích, kdy jsem od něj něco chtěl?", "Did I listen to my body even when I wanted something from it?"]],
  ["General health", ["Dával jsem svému tělu podmínky, které potřebovalo k obnově?", "Did I give my body what it needed to recover?"]],
  ["Mental Health", ["Jak jsem se k sobě choval ve chvílích, kdy mi bylo těžko?", "How did I treat myself when things were hard?"]],
  ["Partnership", ["Kdy jsme si tento týden byli skutečně blízko?", "When did we feel genuinely close this week?"]],
  ["Blood Family wellfear", ["Jak jsem byl tento týden přítomný ve své rodině?", "How was I present with my family this week?"]],
  ["Friendship", ["Komu jsem věnoval opravdovou pozornost a od koho jsem ji přijímal?", "Who had my full attention, and who gave me theirs?"]],
  ["Finances", ["Odpovídalo moje zacházení s penězi tomu, jak chci žít?", "Did the way I handled money reflect the way I want to live?"]],
  ["Business", ["Která moje práce tento týden skutečně někomu prospěla?", "What did I do this week that genuinely helped someone?"]],
  ["Adventure", ["Kdy jsem tento týden vystoupil ze své rutiny a cítil se živý?", "When did I step out of my routine and feel alive this week?"]],
  ["Art", ["Kdy jsem tvořil jen z radosti z tvoření?", "When did I create for the sheer joy of it?"]],
  ["Life mission", ["Které moje rozhodnutí nejlépe vyjadřovalo člověka, kterým chci být?", "Which decision best reflected the person I want to be?"]],
  ["Odpočinek a hra", rest], ["Rest and play", rest],
]);

export const landscapeQuestion = name => prompts.get(name) || [
  "Kdy jsem v této krajině jednal v souladu se svým záměrem?",
  "When did I act in line with my intention in this landscape?",
];

const room = [
  ["Téměř žádný prostor", "Almost no room"],
  ["Výrazně méně, než jsem potřeboval", "Much less than I needed"],
  ["Částečně dostačující", "Partly enough"],
  ["Téměř tolik, kolik jsem potřeboval", "Almost as much as I needed"],
  ["Přesně tolik, kolik jsem potřeboval", "As much as I needed"],
];
export const roomDescription = n => room[n - 1] || ["", ""];

// A quick review updates only the selected dimensions. Keep the saved text,
// the intended next step, the weekly focus and the previous weeks intact.
export function quickDraft(value, week) {
  const { dulezitost, zit } = areaReviewDraft(value,week);
  const review = areaReviewFor(value,week);
  return { dulezitost:areaImportanceDue(value,week) ? 0 : dulezitost, zit,
    before:review?.reviewedAt ?? null, prior:dulezitost };
}

export function quickReady(coll, week, changes, areas) {
  if (!week || areaReviewWeek(week) !== week || !changes.length) return false;
  return changes.every(({name, draft}) => {
    if (!areas.some(a => a.name === name) || !canSaveAreaReview(draft)) return false;
    const fresh = quickDraft(coll.areaVlq?.[name],week);
    return draft.before === fresh.before && draft.prior === fresh.prior;
  });
}

export function saveQuickReviews(coll, week, changes, areas, now, at) {
  if (areaReviewWeek(now) !== week || !quickReady(coll,week,changes,areas)) return coll;
  return changes.reduce((result,{name,draft}) => {
    const values = areaReviewDraft(result.areaVlq?.[name],week);
    return saveLandscapeWeek(result,name,week,{...values,dulezitost:draft.dulezitost,zit:draft.zit},at);
  },coll);
}
