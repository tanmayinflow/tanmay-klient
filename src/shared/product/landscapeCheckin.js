import {
  areaImportanceDue, areaReviewDraft, areaReviewFor, areaReviewWeek,
  canSaveAreaReview, saveLandscapeWeek, changeAreaRating, areaReviewRow,
} from "./areaReviews.js";

import { isRestLandscape } from "./practice.js";

const intentions = new Map([
  ["Body", ["Chci se v těle cítit doma, zkoušet, co dokáže, a vnímat, kdy potřebuje ubrat.", "I want to feel at home in my body, explore what it can do and notice when to ease off."]],
  ["General health", ["Chci dopřát tělu dost spánku, jíst s pozorností a dát si čas na zotavení.", "I want to sleep enough, eat with attention and give myself time to recover."]],
  ["Mental Health", ["Chci si všímat toho, co cítím, a zacházet se sebou laskavě i v těžkých chvílích.", "I want to notice what I feel and treat myself kindly when things are hard."]],
  ["Partnership", ["Chci vytvářet vztah, ve kterém můžeme být oba svobodní, pravdiví, hraví a zároveň se o sebe opřít.", "I want a relationship where we can both be free, honest and playful, and lean on each other."]],
  ["Blood Family wellfear", ["Chci mít na své blízké čas, být jim nablízku a umět říct, kde jsou moje hranice.", "I want to make time for my family, stay close and be clear about my boundaries."]],
  ["Friendship", ["Chci se přátelům ozývat, sdílet s nimi obyčejné chvíle a umět si říct o pomoc.", "I want to reach out to friends, share everyday moments and be able to ask for help."]],
  ["Finances", ["Chci vědět, kam moje peníze jdou, a používat je tak, abych měl svobodu volby.", "I want to know where my money goes and use it in ways that give me freedom to choose."]],
  ["Business", ["Chci dělat práci, která lidem pomáhá, dobře mě uživí a nechá mi čas na vlastní praxi.", "I want my work to help people, support me and leave time for my own practice."]],
  ["Adventure", ["Chci vyrážet do přírody, poznávat neznámá místa a nechat se občas překvapit.", "I want to get outdoors, explore unfamiliar places and leave room for surprise."]],
  ["Art", ["Chci tvořit pro radost a dát tvar tomu, co se mi těžko říká slovy.", "I want to create for joy and give shape to what I find hard to say."]],
  ["Life mission", ["Chci, aby se to, na čem mi záleží, poznalo z mých každodenních rozhodnutí.", "I want my everyday decisions to reflect what matters to me."]],
  ["Rest and play", ["Chci si dopřát chvíle klidu a častěji dělat věci jen tak, pro radost.", "I want to make time for quiet moments and do things just for the joy of it more often."]],
]);

export function landscapeIntention(name,meta,lang) {
  if (typeof meta?.intention==="string") return meta.intention;
  return intentions.get(isRestLandscape(name) ? "Rest and play" : name)?.[lang==="en" ? 1 : 0] || "";
}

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

export const landscapeQuestion = name => prompts.get(isRestLandscape(name) ? "Rest and play" : name) || [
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
  const review = areaReviewRow(value,week);
  return { dulezitost:areaImportanceDue(value,week) ? 0 : dulezitost, zit,
    before:review?.reviewedAt ?? null, withdrawnAt:review?.withdrawnAt, prior:dulezitost };
}

export function quickReady(coll, week, changes, areas) {
  if (!week || areaReviewWeek(week) !== week || !changes.length) return false;
  return changes.every(({name, draft}) => {
    if (!areas.some(a => a.name === name) || !draft) return false;
    if (draft.withdraw ? !areaReviewFor(coll.areaVlq?.[name],week) : !canSaveAreaReview(draft)) return false;
    const fresh = quickDraft(coll.areaVlq?.[name],week);
    return draft.before === fresh.before && draft.withdrawnAt===fresh.withdrawnAt && draft.prior === fresh.prior;
  });
}

export function saveQuickReviews(coll, week, changes, areas, now, at) {
  if (areaReviewWeek(now) !== week || !quickReady(coll,week,changes,areas)) return coll;
  return changes.reduce((result,{name,draft}) => {
    if (draft.withdraw) return changeAreaRating(result,name,week,{reviewedAt:draft.before},at,true);
    const values = areaReviewDraft(result.areaVlq?.[name],week);
    return saveLandscapeWeek(result,name,week,{...values,dulezitost:draft.dulezitost,zit:draft.zit},at);
  },coll);
}
