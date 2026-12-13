// Weekly landscape reflections. Existing undated and monthly ratings are left
// untouched: only an explicit save creates a dated weekly review.
const DAY = 86400000;
function roomPreference(value) {
  return ["less", "same", "more"].includes(value) ? { spaceNext:value } : {};
}
const validScore = value => Number.isInteger(value) && value >= 1 && value <= 5;

function dateValue(iso) {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const value = Date.parse(iso + "T12:00:00Z");
  return Number.isFinite(value) && new Date(value).toISOString().slice(0, 10) === iso ? value : null;
}

// Dates are local calendar dates supplied by the app. Arithmetic uses UTC noon
// so DST and timezone offsets cannot move the Monday into a different day.
export function areaReviewWeek(iso) {
  const value = dateValue(iso);
  if (value === null) return null;
  const day = new Date(value).getUTCDay();
  return new Date(value - ((day + 6) % 7) * DAY).toISOString().slice(0, 10);
}

export function shiftAreaReviewWeek(week, count) {
  const value = dateValue(week);
  if (value === null || !Number.isInteger(count)) return null;
  return new Date(value + count * 7 * DAY).toISOString().slice(0, 10);
}

export function areaReviewWeekEnd(week) {
  const value = dateValue(week);
  return value === null ? null : new Date(value + 6 * DAY).toISOString().slice(0, 10);
}

export function areaReviewRow(value, date) {
  const week = areaReviewWeek(date);
  const review = week && value?.weeks?.[week];
  if (!review || !validScore(review.dulezitost) || !validScore(review.zit)
    || !Number.isFinite(review.reviewedAt) || review.reviewedAt <= 0) return null;
  return review;
}

// Withdrawal affects ratings only. Keep the written reflection and the independent weekly plan.
export function areaReviewFor(value,date) {
  const row=areaReviewRow(value,date);
  return row?.withdrawnAt ? null : row;
}

export function changeAreaRating(coll,name,date,before,at,withdraw) {
  const week=areaReviewWeek(date);
  const area=coll?.areaVlq?.[name];
  const row=areaReviewRow(area,date);
  if (!row || !before || !Number.isFinite(at) || at<=0 || typeof withdraw!=="boolean"
    || row.reviewedAt!==before.reviewedAt || row.withdrawnAt!==before.withdrawnAt
    || !!row.withdrawnAt===withdraw) return coll;
  const updated={...row};
  if (withdraw) updated.withdrawnAt=at;
  else delete updated.withdrawnAt;
  return {...coll,areaVlq:{...coll.areaVlq,[name]:{...area,weeks:{...area.weeks,[week]:updated}}}};
}

export function areaReviewWeeks(value, date) {
  const current = areaReviewWeek(date);
  return Object.keys(value?.weeks || {}).filter(week => week <= current
    && areaReviewWeek(week) === week && areaReviewFor(value, week))
    .sort((a, b) => b.localeCompare(a));
}

export function areaReviewDraft(value, date) {
  const saved = areaReviewFor(value, date);
  if (saved) return {
    dulezitost: saved.dulezitost, zit: saved.zit,
    nextStep: typeof saved.nextStep === "string" ? saved.nextStep : "",
    ...roomPreference(saved.spaceNext),
    ...(typeof saved.reflection === "string" && saved.reflection ? {reflection:saved.reflection} : {}),
  };
  const previous = areaReviewRow(value,date);
  const latest = areaReviewFor(value, areaReviewWeeks(value, date)[0]);
  return {
    dulezitost: latest?.dulezitost || 0,
    zit: 0,
    nextStep: typeof previous?.nextStep === "string" ? previous.nextStep : "",
    ...(typeof previous?.reflection === "string" && previous.reflection ? {reflection:previous.reflection} : {}),
  };
}

export function canSaveAreaReview(value) {
  return validScore(value?.dulezitost) && validScore(value?.zit);
}

// Apply inside persistColl's functional updater, preserving the latest state
// rather than overwriting another week with the editor's earlier snapshot.
export function saveAreaReview(coll, name, date, values, reviewedAt) {
  const week = areaReviewWeek(date);
  if (!week || typeof name !== "string" || !name.trim() || !canSaveAreaReview(values)
    || !Number.isFinite(reviewedAt) || reviewedAt <= 0) return coll;
  const previous = coll?.areaVlq?.[name] || {};
  return {
    ...coll,
    areaVlq: {
      ...coll?.areaVlq,
      [name]: {
        ...previous,
        weeks: {
          ...previous.weeks,
          [week]: {
            dulezitost: values.dulezitost,
            zit: values.zit,
            nextStep: typeof values.nextStep === "string" ? values.nextStep.trim().slice(0, 600) : "",
            ...roomPreference(values.spaceNext),
            ...(typeof values.reflection === "string" && values.reflection.trim()
              ? {reflection:values.reflection.trim().slice(0,600)} : {}),
            ...(typeof values.plannedStep === "string" && values.plannedStep.trim()
              ? { plannedStep:values.plannedStep.trim().slice(0,600) } : {}),
            reviewedAt,
          },
        },
      },
    },
  };
}

// A review week belongs to the quarter of its Monday. Prior reviewed weeks
// are immutable snapshots. Only importance carries into a fresh draft.
export function areaImportanceDue(value, date) {
  const week = areaReviewWeek(date);
  const latest = areaReviewWeeks(value, date)[0];
  const quarter = w => w.slice(0,4) + "-" + Math.floor((Number(w.slice(5,7)) - 1) / 3);
  return !week || !latest || quarter(week) !== quarter(latest);
}

// Choosing a landscape and writing a step are independent of rating it.
// One key per week prevents several landscapes from all becoming the focus.
function cleanFocus(value) {
  if (typeof value?.area !== "string" || !value.area.trim()) return null;
  return { area:value.area, step:typeof value.step === "string" ? value.step.trim().slice(0,600) : "" };
}

export function compassFocus(coll, date, areas) {
  const week = areaReviewWeek(date);
  const focus = week && cleanFocus(coll?.compassWeeks?.[week]);
  if (!focus || (areas && !areas.some(a => a.name === focus.area))) return null;
  return focus;
}

export function sameCompassFocus(a,b) {
  return a?.area === b?.area && a?.step === b?.step;
}

export function saveCompassFocus(coll, date, choice, before) {
  const week = areaReviewWeek(date);
  const current = compassFocus(coll,date);
  const next = cleanFocus(choice);
  if (!week || (choice !== null && !next) || !sameCompassFocus(current,before) || sameCompassFocus(current,next)) return coll;
  const compassWeeks = { ...coll.compassWeeks };
  if (next) compassWeeks[week] = next;
  else delete compassWeeks[week];
  return { ...coll, compassWeeks };
}

export function renameCompassFocus(coll, oldName, newName) {
  if (!coll.compassWeeks || !oldName || !newName || oldName === newName) return coll;
  const compassWeeks = Object.fromEntries(Object.entries(coll.compassWeeks).map(([week,choice]) =>
    [week, choice?.area === oldName ? { ...choice, area:newName } : choice]));
  return { ...coll, compassWeeks };
}

// Only a deliberate change to the upcoming week may replace its selection.
// Old per-landscape notes stay in their original records, even through edits.
export function saveLandscapeWeek(coll, name, date, values, reviewedAt, change) {
  const following = shiftAreaReviewWeek(areaReviewWeek(date),1);
  const before = compassFocus(coll,following);
  if (change && (!sameCompassFocus(before,change.before) ||
    (change.choice === null ? before?.area !== name : change.choice?.area !== name))) return coll;
  const existing = areaReviewRow(coll?.areaVlq?.[name],date);
  // A later edit to Monday’s focus must not rewrite Sunday's reflection.
  const plannedStep = change ? change.choice?.step : existing?.plannedStep;
  const saved = saveAreaReview(coll,name,date,{ ...values, nextStep:existing?.nextStep || "", plannedStep },reviewedAt);
  return saved === coll || !change ? saved : saveCompassFocus(saved,following,change.choice,before);
}
