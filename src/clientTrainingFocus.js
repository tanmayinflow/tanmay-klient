import { clientSchedule } from "./training/clientSchedule.js";

// Use the calendar's joins and date overrides. History from a withdrawn
// prescription stays in the calendar, never in the current plan shortcut.
export function clientTrainingFocus({ delivery, schedule, sessions, today }) {
  if (!delivery?.plans?.length) return { kind: "empty" };
  const rows = clientSchedule({ plans: delivery.plans, templates: delivery.templates, schedule, sessions });
  let running, due, upcoming, undated, past, missing = false, completed = false;
  for (const row of rows) {
    if (!row.plan) continue;
    if (row.record?.state === "done") { completed = true; continue; }
    if (row.record) {
      if (!running || (row.date === today && running.date !== today) ||
        (running.date !== today && row.date > running.date)) running = row;
    } else if (!row.template) missing = true;
    else if (row.date === today) due ??= row;
    else if (!row.date) undated ??= row;
    else if (row.date > today) {
      if (!upcoming || row.date < upcoming.date) upcoming = row;
    } else if (!past || row.date > past.date) past = row;
  }
  if (running?.date === today) return { kind: "resume", row: running };
  if (due) return { kind: "today", row: due };
  if (running) return { kind: "resume", row: running };
  if (upcoming) return { kind: "next", row: upcoming };
  if (undated) return { kind: "schedule", row: undated };
  if (past) return { kind: "reschedule", row: past };
  return { kind: missing || !completed ? "unavailable" : "complete" };
}
