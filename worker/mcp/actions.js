import { roomNames, roomExists, recordFields } from "../../src/ai/rooms.js";
import { liveGrant, fail, roomState, versionOf, listChanges, queue, undo } from "./store.js";

export async function callTool(db, conn, name, args = {}) {
  const user = conn.user,
    state = await roomState(db, user),
    version = await versionOf(db, user);
  const allowed = roomNames.filter(
    (room) => state.rooms[room] && ["read", "write"].includes(conn.perms[room]),
  );
  const visible = allowed.filter((room) => state.ready[room] === version),
    room = args.room;
  if (name === "app_overview")
    return {
      rooms: allowed.map((key) => ({
        room: key,
        permission: conn.perms[key],
        synced: visible.includes(key),
      })),
      fields: ["title", "text", "date", "tag", "tags", "folder"],
      sync: "Otevřete klientskou aplikaci online, aby se přenesly změny.",
    };
  if (name === "changes_list")
    return { changes: await listChanges(db, user, { connection: conn.id, rooms: allowed }) };
  if (name === "change_undo") return undo(db, user, conn, args.seq);
  if (name !== "search" || room !== undefined) {
    if (!roomExists(room) || !allowed.includes(room)) throw fail("room-disabled", 403);
  }
  if (name === "create_record" || name === "update_record") {
    if (conn.perms[room] !== "write") throw fail("read-only", 403);
    const fields = recordFields(args.fields);
    if (!fields) throw fail("invalid-fields");
    if (name === "create_record") {
      const id = crypto.randomUUID();
      const after = { date: new Date().toISOString().slice(0, 10), ...fields };
      return queue(db, user, conn, { tool: name, room, id, op: { type: "add", id, after } });
    }
    if (!visible.includes(room)) throw fail("open-app-to-sync", 409);
    const row = await readRecord(db, conn, room, args.id);
    if (!row) throw fail("missing", 404);
    const before = Object.fromEntries(Object.keys(fields).map((k) => [k, row[k] ?? null]));
    return queue(db, user, conn, {
      tool: name,
      room,
      id: args.id,
      op: { type: "patch", id: args.id, before, after: fields },
    });
  }
  if (name === "read_record") {
    if (!visible.includes(room)) throw fail("open-app-to-sync", 409);
    const record = await readRecord(db, conn, room, args.id);
    if (!record) throw fail("missing", 404);
    const offset = Math.max(0, Number(args.offset) || 0),
      text = record.text || "";
    return {
      record: { ...record, text: text.slice(offset, offset + 16000) },
      nextOffset: offset + 16000 < text.length ? offset + 16000 : null,
    };
  }
  if (name === "list_records" || name === "search") {
    const rooms = room ? [room] : visible;
    if (room && !visible.includes(room)) throw fail("open-app-to-sync", 409);
    if (!rooms.length) return { records: [], waiting: allowed.length > 0 };
    const limit = Math.max(1, Math.min(50, Number(args.limit) || 20));
    const query = name === "search" ? String(args.query || "").toLowerCase() : "";
    const { results } = await db
      .prepare(
        `SELECT a.room,a.id,json_extract(a.body,'$.title') AS title,json_extract(a.body,'$.date') AS date,
      substr(json_extract(a.body,'$.text'),1,160) AS preview FROM ai_records a
      JOIN ai_room_settings s ON s.user_id=a.user_id AND s.room=a.room AND ${liveGrant("s", "read", "?")}
      AND s.ready_version=COALESCE((SELECT version FROM state_documents WHERE user_id=a.user_id),(SELECT version FROM state WHERE user_id=a.user_id),0)
      WHERE a.user_id=? AND a.room IN (${rooms.map(() => "?").join(",")}) AND (?='' OR instr(lower(a.body),?)>0)
      ORDER BY date DESC,a.id LIMIT ? OFFSET ?`,
      )
      .bind(conn.id, user, ...rooms, query, query, limit, Math.max(0, Number(args.offset) || 0))
      .all();
    return { records: results };
  }
  throw fail("unknown-tool", 404);
}
async function readRecord(db, conn, room, id) {
  const row = await db
    .prepare(
      `SELECT a.body FROM ai_records a
    JOIN ai_room_settings s ON s.user_id=a.user_id AND s.room=a.room AND ${liveGrant("s", "read", "?")}
    WHERE a.user_id=? AND a.room=? AND a.id=? AND s.ready_version=COALESCE(
      (SELECT version FROM state_documents WHERE user_id=a.user_id),(SELECT version FROM state WHERE user_id=a.user_id),0)`,
    )
    .bind(conn.id, conn.user, room, String(id))
    .first();
  return row ? JSON.parse(row.body) : null;
}
