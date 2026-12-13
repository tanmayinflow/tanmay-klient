// Descriptive comparisons within one person's last 30 calendar days.
// The minimum is a display safeguard, not a significance test.
export const PRACTICE_GROUP_MIN = 5;

function dayNumber(date) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const ms = Date.parse(date + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date ? ms / 86400000 : null;
}

function score(row, key) {
  const value = row?.wb?.[key];
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
  const n = Number(value);
  const valid = key === "sleep" ? n >= 0 && n <= 24 : n >= 1 && n <= 5;
  return Number.isFinite(n) && valid ? n : null;
}

function habitMark(row, kind) {
  if (!row?.recorded || !Array.isArray(row.habits)) return null;
  const habits = row.habits;
  if (kind === "deferral") {
    // Only compare days on which the entire scheduled set is accounted for.
    // A blank cell might still become an explicit deferral.
    if (!habits.length || habits.some(h => h.value !== 1 && h.value !== 2)) return null;
    return habits.some(h => h.value === 2) ? 2 : 1;
  }
  const matches = habits.filter(h => h.kind === kind);
  if (matches.length !== 1) return null;
  const mark = matches[0].value;
  return mark === 1 || mark === 2 ? mark : null;
}

const comparisons = [
  ["sleep", "energy", 0], ["meditation", "mood", 0], ["training", "energy", 1],
  ["screens", "sleep", 1], ["sleep", "mood", 0], ["well", "energy", 0],
  ["deferral", "energy", 0],
];

export function practiceInsights(rows, end) {
  const last = dayNumber(end);
  if (last == null) return [];
  const dates = new Map();
  for (const row of rows || []) {
    const day = dayNumber(row?.date);
    if (day != null && day <= last && day >= last - 30) dates.set(day, row);
  }
  const out = [];
  for (const [source, outcome, lag] of comparisons) {
    const continuous = source === "sleep" || source === "well";
    const pairs = [];
    for (let day = last; day > last - 30; day--) {
      const current = dates.get(day), previous = dates.get(day - lag);
      const y = score(current, outcome);
      const x = continuous ? score(previous, source) : habitMark(previous, source);
      if (x != null && y != null) pairs.push({ date: current.date, from: previous.date, x, y });
    }
    if (pairs.length < 2 * PRACTICE_GROUP_MIN) continue;
    let median = null;
    if (continuous) {
      const values = pairs.map(p => p.x).sort((a, b) => a - b);
      median = (values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) / 2;
    }
    const groups = [[], []];
    for (const pair of pairs) {
      const group = continuous ? Number(pair.x >= median) : Number(pair.x === 2);
      groups[group].push(pair);
    }
    if (groups.some(group => group.length < PRACTICE_GROUP_MIN)) continue;
    out.push({
      source, outcome, lag, median, pairs,
      groups: groups.map(group => ({
        count: group.length,
        mean: group.reduce((sum, p) => sum + p.y, 0) / group.length,
      })),
    });
  }
  return out;
}
