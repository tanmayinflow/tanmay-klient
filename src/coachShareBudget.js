// The public summary has a 100,000 character limit. During a chunked save,
// the Worker also serializes it as a JSON string inside 200 kB of metadata.
// Allow 2 kB for the module names, six command receipts and envelope.
const CHAR_LIMIT = 100_000;
const STRING_BYTE_LIMIT = 198_000;
const encoder = new TextEncoder();
const stringBytes = text => encoder.encode(JSON.stringify(text)).length;

function newestFirst(a, b) {
  if (a.date !== b.date) return a.date > b.date ? -1 : 1;
  return (b.endedAt || b.startedAt || 0) - (a.endedAt || a.startedAt || 0);
}

// Only accepts the already projected, opted-in summaries. Keep the original
// record order when everything fits. Never truncate an individual result or
// message, and never write the shortened history to the private document.
export function fitCoachShare(snapshot) {
  const full = JSON.stringify(snapshot);
  if (full.length <= CHAR_LIMIT && stringBytes(full) <= STRING_BYTE_LIMIT) {
    return { snapshot, limited: false };
  }
  const { habits, goals, training } = snapshot;
  const out = {};
  if (habits) out.habits = { ...habits, rows: [] };
  if (goals) out.goals = [];
  if (training) out.training = { ...training, sched: {}, sessions: [] };
  const empty = JSON.stringify(out);
  let chars = CHAR_LIMIT - empty.length;
  let bytes = STRING_BYTE_LIMIT - stringBytes(empty);
  const fits = fragment => {
    if (fragment.length > chars) return false;
    // The string delimiters are counted once, in the empty envelope.
    const cost = stringBytes(fragment) - 2;
    if (cost > bytes) return false;
    chars -= fragment.length;
    bytes -= cost;
    return true;
  };
  const append = (rows, target) => {
    for (const row of rows) {
      if (fits((target.length ? ',' : '') + JSON.stringify(row))) target.push(row);
    }
  };
  if (habits) append(habits.rows, out.habits.rows);
  if (goals) append(goals, out.goals);
  if (training) {
    const schedules = [];
    for (const [plan, dates] of Object.entries(training.sched)) {
      const entry = JSON.stringify(plan) + ':' + JSON.stringify(dates);
      if (fits((schedules.length ? ',' : '') + entry)) schedules.push([plan, dates]);
    }
    out.training.sched = Object.fromEntries(schedules);
    append([...training.sessions].sort(newestFirst), out.training.sessions);
  }
  return { snapshot: out, limited: true, totalSessions: training?.sessions.length };
}
