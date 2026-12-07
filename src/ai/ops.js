import { ROOMS, publicFields, recordFields, roomExists } from "./rooms.js";
export const AI_SEQ_KEY = "tmAiSeq";
const equal = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export function applyOperation(coll, row, available = () => true) {
  if (!roomExists(row.room) || !available(row.room)) return { coll, status: "skipped" };
  const key = ROOMS[row.room].key,
    list = Array.isArray(coll[key]) ? coll[key] : [];
  const op = row.op,
    id = op?.id;
  if (typeof id !== "string" || !id) return { coll, status: "invalid" };
  const index = list.findIndex((item) => item?.id === id),
    item = list[index];
  if (item?.zamek) return { coll, status: "skipped" };
  const addedEntry = (fields) => ({ id, ...fields, ...(row.room === "denik" ? { committed: true } : {}) });
  if (op.type === "add" && recordFields(op.after)) {
    if (item || coll.trash?.some((t) => t.entryKind === key && t.data?.id === id))
      return { coll, status: "skipped" };
    return { coll: { ...coll, [key]: [addedEntry(op.after), ...list] }, status: "applied" };
  }
  if (!item) return { coll, status: "skipped" };
  if (op.type === "undo-add") {
    // Keep an entry if the client edited it or attached anything after creation.
    const expected = addedEntry(op.before);
    if (
      Object.keys(item).length !== Object.keys(expected).length ||
      Object.keys(item).some((k) => !equal(item[k], expected[k]))
    )
      return { coll, status: "skipped" };
    const trashed = {
      tid: "ai-" + row.seq,
      kind: "entry",
      entryKind: key,
      index,
      data: item,
      label: String(item.title || item.text || id).slice(0, 80),
      trashedAt: row.createdAt,
    };
    return {
      coll: { ...coll, [key]: list.filter((_, i) => i !== index), trash: [trashed, ...(coll.trash || [])] },
      status: "applied",
    };
  }
  if (op.type !== "patch") return { coll, status: "invalid" };
  const changed = Object.keys(op.after || {}),
    next = { ...item };
  if (
    !changed.length ||
    changed.some((k) => !Object.hasOwn(publicFields({ [k]: op.after[k] ?? (k === "tags" ? [] : "") }), k))
  )
    return { coll, status: "invalid" };
  if (changed.some((k) => !equal(item[k], op.before?.[k]))) return { coll, status: "skipped" };
  for (const key of changed) {
    if (op.after[key] == null) delete next[key];
    else next[key] = op.after[key];
  }
  return {
    coll: { ...coll, [key]: list.map((entry, i) => (i === index ? next : entry)) },
    status: "applied",
  };
}
export function replay(coll, rows, available) {
  let next = coll,
    last = Number(coll[AI_SEQ_KEY]) || 0;
  const results = [];
  for (const row of rows) {
    if (!Number.isSafeInteger(row.seq) || row.seq <= last) continue;
    const result = applyOperation(next, row, available);
    next = result.coll;
    last = row.seq;
    results.push({ seq: last, status: result.status });
  }
  // Persist the receipts with the document so a tab crash cannot lose the
  // outcome between saving the local state and acknowledging the queue.
  if (results.length)
    next = {
      ...next,
      [AI_SEQ_KEY]: last,
      tmAiReceipts: [...(next.tmAiReceipts || []), ...results].slice(-150),
    };
  return next;
}
