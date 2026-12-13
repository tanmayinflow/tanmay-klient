import { areaReviewFor, areaReviewWeek, compassFocus, shiftAreaReviewWeek } from "./areaReviews.js";

// Keep the same Monday columns in every row, including weeks without a rating.
// The weekly focus and the preference for next week are separate choices.
export function landscapeOverview({ areas, coll, week, span }) {
  if (!Array.isArray(areas) || !week || areaReviewWeek(week) !== week || ![4, 13, 52].includes(span)) {
    return { weeks: [], rows: [] };
  }
  const weeks = Array.from({ length: span }, (_, i) => shiftAreaReviewWeek(week, i + 1 - span));
  const focusNames = weeks.map(date => compassFocus(coll, date, areas)?.area);
  const rows = areas.map(({ name }) => {
    const value = coll?.areaVlq?.[name];
    const counts = { more: 0, less: 0, same: 0, focus: 0 };
    let total = 0, count = 0;
    const points = weeks.map((date, index) => {
      const review = areaReviewFor(value, date);
      const choice = ["more", "less", "same"].includes(review?.spaceNext) ? review.spaceNext : null;
      const focus = focusNames[index] === name;
      if (focus) counts.focus++;
      if (choice) counts[choice]++;
      if (review) {
        count++;
        total += review.zit;
      }
      return {
        week: date, score: review?.zit ?? null, choice,
        importance: review?.dulezitost ?? null, focus,
      };
    });
    return { name, count, mean: count ? total / count : null, ...counts, points };
  });
  return { weeks, rows };
}
