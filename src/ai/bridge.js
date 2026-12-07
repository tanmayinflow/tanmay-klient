import { roomNames, roomRecords } from "./rooms.js";
import { AI_SEQ_KEY, replay } from "./ops.js";

async function signature(record) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(record)));
  return Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, "0")).join("");
}

export function startClientAiBridge(
  { fetcher, current, available, synced, latest, view, persist },
  { win = window, doc = document, delay = 1600, period = 60_000 } = {},
) {
  let stopped = false,
    running = false,
    inactive = false,
    again = false,
    timer;
  const valid = () => !stopped && current();
  async function api(path, body) {
    if (!valid()) throw Error("account-changed");
    const response = await fetcher(
      "/api/ai/" + path,
      body
        ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
        : {},
    );
    if (!valid() || !response.ok) throw Error("bridge-unavailable");
    const data = await response.json();
    if (!valid() || !data.ok) throw Error("bridge-unavailable");
    return data;
  }
  async function mirror(room, coll, version, generation) {
    const { sigs } = await api("bridge/sigs?room=" + room);
    const changed = [],
      ids = new Set();
    for (const record of roomRecords(coll, room)) {
      if (!valid() || !available(room) || view() !== coll) throw Error("document-changed");
      ids.add(record.id);
      const sig = await signature(record);
      if (sigs[record.id] !== sig) changed.push({ id: record.id, sig, rec: record });
    }
    const removed = Object.keys(sigs).filter((id) => !ids.has(id));
    // Keep requests within D1 and Worker byte limits even for long notes.
    let upserts = [],
      size = 0;
    async function flush(deletes = []) {
      if (!valid() || !available(room) || !synced() || view() !== coll) throw Error("document-changed");
      await api("bridge/mirror", { room, version, generation, upserts, deletes });
      upserts = [];
      size = 0;
    }
    for (const row of changed) {
      const length = new TextEncoder().encode(JSON.stringify(row)).length;
      if (upserts.length && (upserts.length >= 40 || size + length > 260_000)) await flush();
      upserts.push(row);
      size += length;
    }
    if (upserts.length) await flush();
    for (let i = 0; i < removed.length; i += 40) await flush(removed.slice(i, i + 40));
    if (valid() && synced() && view() === coll && available(room))
      await api("bridge/ready", { room, version, generation });
  }
  async function tick() {
    if (running) {
      again = true;
      return;
    }
    if (!valid() || inactive || win.navigator?.onLine === false) return;
    running = true;
    try {
      const pull = await api("bridge?after=" + (Number(view()?.[AI_SEQ_KEY]) || 0));
      inactive = !pull.active;
      if (inactive || !synced() || !(await latest()) || !valid()) return;
      const coll = view();
      const receipts = (coll.tmAiReceipts || []).filter((r) => pull.awaiting.includes(r.seq));
      if (receipts.length) await api("bridge/ack", { results: receipts });
      for (const room of roomNames)
        if (pull.rooms[room] && available(room) && pull.ready[room] !== pull.version)
          await mirror(room, coll, pull.version, pull.generations[room]);
      if (pull.ops.length && valid() && synced() && view() === coll) {
        const fresh = await api("bridge?after=" + (Number(coll[AI_SEQ_KEY]) || 0));
        if (fresh.version === pull.version && valid() && synced() && view() === coll) {
          persist((prev) => (valid() && prev === coll ? replay(prev, fresh.ops, available) : prev));
        }
      }
    } catch {
      /* Offline, a newer version or a changed account retries on the next event. */
    } finally {
      running = false;
      if (again) {
        again = false;
        schedule(200);
      }
    }
  }
  const schedule = (ms) => {
    if (!stopped) {
      win.clearTimeout(timer);
      timer = win.setTimeout(tick, ms);
    }
  };
  const changed = () => {
    inactive = false;
    schedule(0);
  };
  const saved = () => {
    if (!inactive) schedule(800);
  };
  const visible = () => {
    if (doc.visibilityState === "visible") saved();
  };
  const interval = win.setInterval(visible, period);
  win.addEventListener("tm-ai-connections-changed", changed);
  win.addEventListener("tm-ai-tick", saved);
  doc.addEventListener("visibilitychange", visible);
  schedule(delay);
  return () => {
    stopped = true;
    win.clearTimeout(timer);
    win.clearInterval(interval);
    win.removeEventListener("tm-ai-connections-changed", changed);
    win.removeEventListener("tm-ai-tick", saved);
    doc.removeEventListener("visibilitychange", visible);
  };
}
