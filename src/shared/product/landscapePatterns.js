import { areaReviewFor, areaReviewWeek, compassFocus, shiftAreaReviewWeek } from "./areaReviews.js";
import { shiftISO } from "./practice.js";
import { bodyChartRuns } from "./practiceReview.js";

// Display thresholds, not statistical tests. All reported weeks are returned
// so the person can check the original records. No ranking of life domains.
const MIN_GROUP = 5;
const dates = rows => rows.map(row => row.week);
const mean = values => values.reduce((a,b) => a + b, 0) / values.length;
const format = value => value.toFixed(1).replace(".", ",");

function recentPatterns(rows, coll, name, areas) {
  const result = [];
  // Up to two missed reviews are fine. Missing preferences do not count as
  // votes for "same", and a change of direction stops the old reminder.
  const recent = rows.slice(0,8).filter(r => r.review).slice(0,6);
  const latest = recent[0]?.review;
  const id = latest?.spaceNext;
  if (recent.length === 6 && latest.dulezitost >= 4 && (id === "more" || id === "less")) {
    const n = recent.filter(({review}) => review.dulezitost >= 4 && review.spaceNext === id).length;
    if (n >= 4) result.push({
      id, weeks:dates(recent),
      cs:`V posledních 6 hodnoceních se ${n}× objevila volba „${id === "more" ? "Více" : "Méně"}“ při důležitosti 4 nebo 5.`,
      en:`In ${n} of the last 6 reviews you chose ${id} room while rating importance 4 or 5.`,
    });
  }
  // A focus is an explicit choice even without a review. Never bridge a gap.
  const lastThree = rows.slice(0,3);
  if (lastThree.every(r => compassFocus(coll,r.week,areas)?.area === name)) result.push({
    id:"focus", weeks:dates(lastThree),
    cs:"Tato krajina byla tvou volbou v každém z posledních tří týdnů.",
    en:"You chose this landscape for the past three weeks in a row.",
  });
  return result;
}

function split(rows) {
  const high = rows.filter(r => r.review.zit >= 4);
  const low = rows.filter(r => r.review.zit <= 2);
  return high.length >= MIN_GROUP && low.length >= MIN_GROUP ? [high,low] : null;
}

function pairedChoice(rows, areas, name, reviewOf) {
  // Prefer coverage over the size of the difference. "More" describes the
  // explicit NEXT-week choice, not time actually spent in another landscape.
  let best = null;
  for (const {name:other} of areas) {
    if (!other || other === name) continue;
    const value = reviewOf(other);
    const paired = rows.map(r => ({ ...r, choice:areaReviewFor(value,r.week)?.spaceNext }))
      .filter(r => ["more","less","same"].includes(r.choice));
    const groups = split(paired);
    if (!groups || (best && paired.length <= best.weeks.length)) continue;
    const [high,low] = groups;
    const [a,b] = groups.map(group => group.filter(r => r.choice === "more").length);
    if (Math.abs(a/high.length - b/low.length) < 0.5) continue;
    best = {
      id:"together", other, weeks:dates(paired),
      cs:`Když měl prostor v této krajině hodnocení 4–5, u krajiny „{other}“ se na další týden objevila volba „Více“ ${a}× z ${high.length}. Při hodnocení 1–2 to bylo ${b}× z ${low.length}.`,
      en:`In weeks with room rated 4–5 here, you chose more room for “{other}” the next week ${a} out of ${high.length} times. With ratings of 1–2 it was ${b} out of ${low.length}.`,
    };
  }
  return best;
}

function measuredPatterns(rows, dayAt, start) {
  if (typeof dayAt !== "function") return [];
  const records = rows.map(row => ({...row, days:Array.from({length:7},(_,i) => {
    const date = shiftISO(row.week,i);
    return start && date < start ? null : dayAt(date);
  })}));
  const result = [];
  for (const id of ["sleep","energy"]) {
    // At least four measured days per week. Weight weeks equally and suppress
    // comparisons that could be explained by a single outlying week.
    const measured = records.flatMap(({days,week,review}) => {
      const points = bodyChartRuns(days,id).flat();
      return points.length < 4 ? [] : [{week,review,value:mean(points.map(p => p[1]))}];
    });
    const groups = split(measured);
    if (!groups) continue;
    const [high,low] = groups.map(g => g.map(r => r.value).sort((a,b) => a-b));
    const a = mean(high), b = mean(low);
    const [above,below] = a > b ? [high,low] : [low,high];
    if (Math.abs(a-b) < 0.5 || mean(above.slice(0,-1)) <= mean(below.slice(1))) continue;
    const sleep = id === "sleep";
    const unit = sleep ? " h" : "/5";
    result.push({
      id, weeks:dates(measured),
      cs:`Při hodnocení prostoru 4–5 (${high.length} týdnů) byl týdenní průměr ${sleep ? "spánku" : "energie"} ${format(a)}${unit}. Při hodnocení 1–2 (${low.length} týdnů) to bylo ${format(b)}${unit}.`,
      en:`With room rated 4–5 (${high.length} weeks), weekly ${id} averaged ${a.toFixed(1)}${unit}. With ratings of 1–2 (${low.length} weeks), it averaged ${b.toFixed(1)}${unit}.`,
    });
  }
  return result;
}

export function landscapePatterns({name,areas,coll,week,dayAt,reviewOf}) {
  if (!week || areaReviewWeek(week) !== week || !areas?.some(a => a.name === name)) return [];
  const value = reviewOf(name);
  const rows = Array.from({length:27},(_,i) => {
    const date = shiftAreaReviewWeek(week,-i);
    return {week:date, review:areaReviewFor(value,date)};
  });
  const out = recentPatterns(rows,coll,name,areas);
  // Compare only closed weeks from the last half year. Leave out neutral
  // ratings, unreviewed dates and all future choices.
  const closed = rows.slice(1).filter(r => r.review && r.review.zit !== 3);
  if (!split(closed)) return out;
  const pair = pairedChoice(closed,areas,name,reviewOf);
  if (pair) out.push(pair);
  return out.concat(measuredPatterns(closed,dayAt,coll?.praxeStart));
}
