import { validDate } from './dateField.js';
import { todayISO } from './practice.js';
import { sourceProgress } from './sources.js';
import { sourceSearchFilter } from './sourceSearch.js';

// A source is counted once, including archived titles. An unknown date never
// puts a title into the current month or year. The library stores local dates.
export function sourceOverview(entries, {pane, period, type, query, limit = 24, today = todayISO()} = {}) {
  const returns = pane === 'revisit';
  const matches = query?.trim() ? sourceSearchFilter(query) : null;
  const counts = {month:0, year:0, all:0};
  const types = new Map();
  const items = [];
  for (const entry of entries) {
    if (returns ? !entry.revisit : sourceProgress(entry.progress) !== 'Finished') continue;
    if (matches && !matches(entry)) continue;
    const value = entry.dateFinished;
    const date = typeof value === 'string' && validDate(value) && value <= today ? value : '';
    const year = date.slice(0, 4) === today.slice(0, 4);
    const month = date.slice(0, 7) === today.slice(0, 7);
    counts.all++;
    if (year) counts.year++;
    if (month) counts.month++;
    if (!returns && ((period === 'month' && !month) || (period === 'year' && !year))) continue;
    const kind = entry.type || 'other';
    types.set(kind, (types.get(kind) || 0) + 1);
    if (!type || kind === type) items.push({entry, date});
  }
  if (!returns) items.sort((a, b) => b.date.localeCompare(a.date));
  const groups = new Map();
  for (const item of items.slice(0, limit)) {
    const key = returns ? 'revisit' : item.date.slice(0, 7);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return {counts, types, groups, total:items.length};
}
