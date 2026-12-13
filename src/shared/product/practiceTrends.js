import { shiftISO } from "./practice.js";
import { bodyChartRuns } from "./practiceReview.js";

// Keep the same slot for each calendar day in every chart, even when the
// caller has no measurements at all for one of the dates.
export function practiceTrends(rows, end, period = 30) {
  const length = period === 90 ? 90 : 30;
  const byDate = new Map(rows.map(row => [row.date, row]));
  const days = Array.from({ length }, (_, i) => {
    const date = shiftISO(end, i + 1 - length);
    return byDate.get(date) || { date };
  });
  const series = {};
  const habitValues = [];
  let kept = 0, planned = 0, recorded = 0;
  for (const { day, recorded: hasRecord } of days) {
    // day.c includes intentional deferrals and uses the plan for this date.
    if (hasRecord && day?.n > 0 && day.c > 0 && day.c <= day.n) {
      habitValues.push(100 * day.c / day.n);
      kept += day.c;
      planned += day.n;
      recorded++;
    } else {
      habitValues.push(null);
    }
  }
  series.habits = {
    values: habitValues, count: recorded, max: 100,
    average: planned ? Math.round(100 * kept / planned) : null,
  };
  for (const key of ["sleep", "energy", "mood", "well"]) {
    const runs = bodyChartRuns(days, key);
    const values = Array(length).fill(null);
    const points = runs.flat();
    for (const [i, value] of points) values[i] = value;
    const average = points.length ? points.reduce((n, [, value]) => n + value, 0) / points.length : null;
    const max = key === "sleep" ? Math.max(12, ...points.map(([, value]) => Math.ceil(value))) : 5;
    series[key] = { runs, values, count: points.length, average, max };
  }
  const seals = Object.fromEntries(["grat", "bodhi", "wild"].map(key =>
    [key, days.filter(row => row.wb?.[key] === true).length]));
  return { days, series, seals, reviews: days.filter(row => row.answers?.length).length };
}
