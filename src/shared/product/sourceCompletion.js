import { todayISO } from "./practice.js";
import { SOURCE_PROGRESS, sourceProgress } from "./sources.js";

// A date records a real transition. Reading old entries, including an
// undated Finished one, never invents history. Reopening retains its date.
export function sourceProgressPatch(entry, next, day = todayISO()) {
  if (next === "Finished" && sourceProgress(entry.progress) !== next && !entry.dateFinished) {
    return { progress: next, dateFinished: day };
  }
  return { progress: next };
}

export function sourceProgressChanges(entries, ids, next, day = todayISO()) {
  if (!SOURCE_PROGRESS.includes(next)) return [];
  const selected = new Set(ids);
  return entries.filter(e => selected.has(e.id) && sourceProgress(e.progress) !== next)
    .map(e => ({
      id: e.id, origin: e.origin, previous: sourceProgress(e.progress),
      patch: sourceProgressPatch(e, next, day),
    }));
}

// Undo owns only the fields written by this operation. A later manual
// correction, including clearing the date, must survive the undo.
export function undoSourceProgress(entry, change) {
  if (!entry || entry.id !== change.id || entry.origin !== change.origin ||
      sourceProgress(entry.progress) !== change.patch.progress) return null;
  const patch = { progress: change.previous };
  if (change.patch.dateFinished && entry.dateFinished === change.patch.dateFinished) patch.dateFinished = "";
  return patch;
}
