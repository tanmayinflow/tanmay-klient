import { ensureStateStorage } from "../../src/shared/product/stateStorage.js";
import { ensureClientModuleCommands } from "../../src/shared/product/clientModulesServer.js";
import { ROOMS, roomNames, roomExists, recordFields, normalizePerms } from "../../src/ai/rooms.js";
import { isOAuthAccessToken, oauthConnectionId } from "./oauth.js";

export const fail = (code, status = 400) => Object.assign(Error(code), { code, status });
const parsed = (v, fallback) => {
  try {
    return JSON.parse(v) ?? fallback;
  } catch {
    return fallback;
  }
};
const schemas = new WeakMap();
const schema = [
  "CREATE TABLE IF NOT EXISTS ai_connections(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,name TEXT NOT NULL,token_hash TEXT NOT NULL UNIQUE,perms TEXT NOT NULL,created_at INTEGER NOT NULL,last_used_at INTEGER,revoked_at INTEGER)",
  "CREATE INDEX IF NOT EXISTS ai_connections_user ON ai_connections(user_id,revoked_at)",
  "CREATE TABLE IF NOT EXISTS ai_room_settings(user_id TEXT NOT NULL, room TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, ready_version INTEGER,generation TEXT NOT NULL DEFAULT '', PRIMARY KEY(user_id,room))",
  "CREATE TABLE IF NOT EXISTS ai_records(user_id TEXT NOT NULL,room TEXT NOT NULL,id TEXT NOT NULL,sig TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(user_id,room,id))",
  "CREATE TABLE IF NOT EXISTS ai_ops(seq INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL,conn_id TEXT NOT NULL,conn_name TEXT NOT NULL,tool TEXT NOT NULL,room TEXT NOT NULL,rec_id TEXT NOT NULL,summary TEXT NOT NULL,op TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',undo_of INTEGER,created_at INTEGER NOT NULL,applied_at INTEGER,receipt TEXT NOT NULL UNIQUE)",
  "CREATE INDEX IF NOT EXISTS ai_ops_user ON ai_ops(user_id,status,seq)",
  "CREATE UNIQUE INDEX IF NOT EXISTS ai_ops_undo ON ai_ops(user_id,undo_of) WHERE undo_of IS NOT NULL AND status!='cancelled'",
];
const modulesSQL = (value) =>
  "SELECT value FROM json_each(CASE WHEN json_valid(" + value + ") THEN " + value + " ELSE '[]' END)";
const memberCheck = (
  user,
  room,
) => `EXISTS(SELECT 1 FROM members m JOIN client_identity_bindings i ON i.user_id=m.user_id AND i.email=lower(trim(m.email))
  WHERE m.user_id=${user} AND NOT EXISTS(SELECT 1 FROM client_access_revocations b WHERE b.user_id=m.user_id AND b.blocked=1)
  AND ${room} IN (${modulesSQL("m.modules")}) AND NOT EXISTS(SELECT 1 FROM client_module_commands k WHERE k.user_id=m.user_id AND k.module=${room} AND k.enabled=0 AND k.applied_at IS NULL))`;
export const liveGrant = (
  settings,
  permission,
  connection = null,
) => `${settings}.enabled=1 AND ${memberCheck(settings + ".user_id", settings + ".room")}
  AND EXISTS(SELECT 1 FROM ai_connections auth WHERE auth.user_id=${settings}.user_id AND auth.revoked_at IS NULL ${connection ? "AND auth.id=" + connection : ""}
  AND json_extract(auth.perms,'$.'||${settings}.room) IN (${permission === "write" ? "'write'" : "'write','read'"}))`;
const invalidate = (user, condition, deny = false) => `
  INSERT OR IGNORE INTO ai_room_settings(user_id,room) SELECT ${user},value FROM json_each('["denik","zapisnik"]') r WHERE NOT EXISTS(SELECT 1 FROM ai_room_settings s WHERE s.user_id=${user} AND s.room=r.value);
  UPDATE ai_room_settings SET ready_version=NULL,generation=lower(hex(randomblob(16))) WHERE user_id=${user} AND ${condition};
  DELETE FROM ai_records WHERE user_id=${user} AND ${condition}${deny ? "" : " AND NOT EXISTS(SELECT 1 FROM ai_room_settings g WHERE g.user_id=ai_records.user_id AND g.room=ai_records.room AND " + liveGrant("g", "read") + ")"};
  UPDATE ai_ops SET status='cancelled' WHERE user_id=${user} AND status='pending' AND ${condition}${deny ? "" : " AND conn_id<>'app' AND NOT EXISTS(SELECT 1 FROM ai_room_settings g WHERE g.user_id=ai_ops.user_id AND g.room=ai_ops.room AND " + liveGrant("g", "write", "ai_ops.conn_id") + ")"};`;
export async function ensureAi(db) {
  let work = schemas.get(db);
  if (!work) {
    const revoke =
      "UPDATE ai_connections SET revoked_at=COALESCE(revoked_at,unixepoch()*1000) WHERE user_id=";
    const cleanup = (user) =>
      revoke +
      user +
      "; UPDATE ai_ops SET status='cancelled' WHERE status='pending' AND user_id=" +
      user +
      "; DELETE FROM ai_records WHERE user_id=" +
      user +
      "; DELETE FROM ai_room_settings WHERE user_id=" +
      user +
      ";";
    work = Promise.all([ensureStateStorage(db), ensureClientModuleCommands(db)])
      .then(() =>
        db.batch(
          [
            ...schema,
            "CREATE TRIGGER IF NOT EXISTS client_ai_grant_insert AFTER INSERT ON ai_connections BEGIN " +
              invalidate("NEW.user_id", "1") +
              " END",
            "CREATE TRIGGER IF NOT EXISTS client_ai_grant_update AFTER UPDATE OF perms,revoked_at ON ai_connections BEGIN " +
              invalidate("NEW.user_id", "1") +
              " END",
            "CREATE TRIGGER IF NOT EXISTS client_ai_room_toggle AFTER UPDATE OF enabled ON ai_room_settings WHEN NEW.enabled!=OLD.enabled BEGIN " +
              invalidate("NEW.user_id", "room=NEW.room") +
              " END",
            ...roomNames.map((room) => {
              const name = "'" + room + "'";
              return (
                "CREATE TRIGGER IF NOT EXISTS client_ai_module_" +
                room +
                " AFTER UPDATE OF modules ON members WHEN " +
                name +
                " IN (" +
                modulesSQL("OLD.modules") +
                ") AND " +
                name +
                " NOT IN (" +
                modulesSQL("NEW.modules") +
                ") BEGIN " +
                invalidate("NEW.user_id", "room=" + name, true) +
                " END"
              );
            }),
            ...["INSERT", "UPDATE"].map(
              (event) =>
                "CREATE TRIGGER IF NOT EXISTS client_ai_command_" +
                event +
                " AFTER " +
                event +
                " ON client_module_commands WHEN NEW.enabled=0 AND NEW.applied_at IS NULL BEGIN " +
                invalidate("NEW.user_id", "room=NEW.module", true) +
                " END",
            ),
            `CREATE TRIGGER IF NOT EXISTS client_ai_prevent_revoked BEFORE INSERT ON ai_connections WHEN
       NOT EXISTS(SELECT 1 FROM members m JOIN client_identity_bindings i ON i.user_id=m.user_id AND i.email=lower(trim(m.email)) WHERE m.user_id=NEW.user_id)
       OR EXISTS(SELECT 1 FROM client_access_revocations r WHERE r.user_id=NEW.user_id AND r.blocked=1) BEGIN SELECT RAISE(ABORT,'access-revoked'); END`,
            "CREATE TRIGGER IF NOT EXISTS client_ai_membership_deleted AFTER DELETE ON members BEGIN " +
              cleanup("OLD.user_id") +
              " END",
            ...["INSERT", "UPDATE"].map(
              (ev) =>
                "CREATE TRIGGER IF NOT EXISTS client_ai_block_" +
                ev +
                " AFTER " +
                ev +
                " ON client_access_revocations WHEN NEW.blocked=1 BEGIN " +
                cleanup("NEW.user_id") +
                " END",
            ),
          ].map((sql) => db.prepare(sql)),
        ),
      )
      .catch((e) => {
        schemas.delete(db);
        throw e;
      });
    schemas.set(db, work);
  }
  await work;
}

const hex = (bytes) => Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, "0")).join("");
const hash = async (token) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
const publicConn = (row) => ({
  id: row.id,
  name: row.name,
  perms: normalizePerms(parsed(row.perms, {})),
  createdAt: row.created_at,
  lastUsedAt: row.last_used_at,
  revokedAt: row.revoked_at,
});
export async function connections(db, user) {
  const { results } = await db
    .prepare(
      "SELECT id,name,perms,created_at,last_used_at,revoked_at FROM ai_connections WHERE user_id=? ORDER BY created_at DESC",
    )
    .bind(user)
    .all();
  return results.map(publicConn);
}
export async function authenticate(db, token, origin) {
  const oauth = isOAuthAccessToken(token);
  if (oauth ? !origin : !/^tm_[a-f0-9]{64}$/.test(token)) return null;
  // A fresh database has no keys. Public traffic never initializes a tenant.
  const table = await db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='ai_connections'")
    .first();
  if (!table) return null;
  const credential = oauth ? await oauthConnectionId(db, origin, token) : await hash(token);
  if (!credential) return null;
  const row = await db
    .prepare(
      `SELECT c.id,c.name,c.perms,c.user_id,c.last_used_at FROM ai_connections c
    JOIN members m ON m.user_id=c.user_id JOIN client_identity_bindings i ON i.user_id=m.user_id AND i.email=lower(trim(m.email))
    WHERE ${oauth ? "c.id=? AND c.token_hash=('oauth:'||c.id)" : "c.token_hash=?"} AND c.revoked_at IS NULL AND NOT EXISTS(SELECT 1 FROM client_access_revocations r WHERE r.user_id=c.user_id AND r.blocked=1)`,
    )
    .bind(credential)
    .first();
  if (!row) return null;
  if (!row.last_used_at || Date.now() - row.last_used_at > 600_000)
    await db
      .prepare("UPDATE ai_connections SET last_used_at=? WHERE user_id=? AND id=? AND revoked_at IS NULL")
      .bind(Date.now(), row.user_id, row.id)
      .run();
  return { id: row.id, name: row.name, user: row.user_id, perms: normalizePerms(parsed(row.perms, {})) };
}
export function oauthConnectionStatement(db, user, id, perms) {
  // A coach can remove a module while the client is confirming the form.
  // Persist only permissions that are still available in the consent transaction.
  return db
    .prepare(`INSERT INTO ai_connections(id,user_id,name,token_hash,perms,created_at)
      VALUES(?1,?2,'ChatGPT',?3,(
        SELECT json_group_object(p.key,p.value) FROM json_each(?4) p
        WHERE p.value IN ('read','write') AND ${memberCheck("?2", "p.key")}
        AND COALESCE((SELECT enabled FROM ai_room_settings s WHERE s.user_id=?2 AND s.room=p.key),1)=1
      ),?5)`)
    .bind(id, user, "oauth:" + id, JSON.stringify(normalizePerms(perms)), Date.now());
}
export async function createConnection(db, user, body) {
  const name = typeof body.name === "string" && body.name.trim().slice(0, 60);
  if (!name) throw fail("name");
  const token = "tm_" + hex(crypto.getRandomValues(new Uint8Array(32))),
    id = crypto.randomUUID();
  await db
    .prepare("INSERT INTO ai_connections(id,user_id,name,token_hash,perms,created_at) VALUES(?,?,?,?,?,?)")
    .bind(id, user, name, await hash(token), JSON.stringify(normalizePerms(body.perms)), Date.now())
    .run();
  return { id, name, token };
}
export async function changeConnection(db, user, id, body) {
  let statement;
  if (body.revoke === true)
    statement = db
      .prepare("UPDATE ai_connections SET revoked_at=COALESCE(revoked_at,?) WHERE user_id=? AND id=?")
      .bind(Date.now(), user, id);
  else if (body.perms && typeof body.perms === "object")
    statement = db
      .prepare("UPDATE ai_connections SET perms=? WHERE user_id=? AND id=? AND revoked_at IS NULL")
      .bind(JSON.stringify(normalizePerms(body.perms)), user, id);
  else throw fail("permissions");
  await db.batch([
    statement,
    ...roomNames.map((room) =>
      db
        .prepare(
          `UPDATE ai_ops SET status='cancelled' WHERE user_id=? AND conn_id=? AND room=? AND status='pending'
     AND NOT EXISTS(SELECT 1 FROM ai_connections c WHERE c.user_id=ai_ops.user_id AND c.id=ai_ops.conn_id AND c.revoked_at IS NULL AND json_extract(c.perms,?)='write')`,
        )
        .bind(user, id, room, "$." + room),
    ),
  ]);
  const result = (await connections(db, user)).find((c) => c.id === id);
  if (!result) throw fail("missing", 404);
  return result;
}
const versionSQL =
  "COALESCE((SELECT version FROM state_documents WHERE user_id=?),(SELECT version FROM state WHERE user_id=?),0)";
export async function versionOf(db, user) {
  return (
    await db
      .prepare("SELECT " + versionSQL + " AS version")
      .bind(user, user)
      .first()
  ).version;
}

export async function roomState(db, user) {
  const [member, settings, commands, conns] = await db.batch([
    db.prepare("SELECT modules FROM members WHERE user_id=?").bind(user),
    db
      .prepare("SELECT room,enabled,ready_version,generation FROM ai_room_settings WHERE user_id=?")
      .bind(user),
    db
      .prepare(
        "SELECT module FROM client_module_commands WHERE user_id=? AND enabled=0 AND applied_at IS NULL",
      )
      .bind(user),
    db.prepare("SELECT perms FROM ai_connections WHERE user_id=? AND revoked_at IS NULL").bind(user),
  ]);
  const installed = parsed(member.results[0]?.modules, []),
    definitions = roomNames.filter(
      (n) =>
        Array.isArray(installed) && installed.includes(n) && !commands.results.some((r) => r.module === n),
    );
  const rooms = {},
    shared = {},
    ready = {},
    generations = {};
  for (const n of roomNames) {
    const row = settings.results.find((r) => r.room === n);
    rooms[n] = definitions.includes(n) && row?.enabled !== 0;
    shared[n] = rooms[n] && conns.results.some((c) => ["read", "write"].includes(parsed(c.perms, {})[n]));
    ready[n] = row?.ready_version ?? null;
    generations[n] = row?.generation || "";
  }
  return { definitions, rooms, shared, ready, generations, active: conns.results.length > 0 };
}
export async function setRooms(db, user, patch) {
  const keys = roomNames.filter((n) => typeof patch?.[n] === "boolean");
  if (keys.length)
    await db.batch(
      keys.map((n) =>
        db
          .prepare(
            "INSERT INTO ai_room_settings(user_id,room,enabled) VALUES(?,?,?) ON CONFLICT(user_id,room) DO UPDATE SET enabled=excluded.enabled,ready_version=NULL",
          )
          .bind(user, n, Number(patch[n])),
      ),
    );
  return (await roomState(db, user)).rooms;
}
export async function sigs(db, user, room) {
  if (!roomExists(room) || !(await roomState(db, user)).shared[room]) throw fail("room-disabled", 403);
  const { results } = await db
    .prepare("SELECT id,sig FROM ai_records WHERE user_id=? AND room=?")
    .bind(user, room)
    .all();
  return Object.fromEntries(results.map((r) => [r.id, r.sig]));
}
export async function mirror(db, user, body, ready = false) {
  const { room, version, generation } = body;
  const guard =
    "EXISTS(SELECT 1 FROM ai_room_settings g WHERE g.user_id=? AND g.room=? AND g.generation=? AND " +
    liveGrant("g", "read") +
    ")";
  if (!roomExists(room) || !(await roomState(db, user)).shared[room]) throw fail("room-disabled", 403);
  if (
    typeof generation !== "string" ||
    generation !== (await roomState(db, user)).generations[room] ||
    !Number.isSafeInteger(version) ||
    version !== (await versionOf(db, user))
  )
    throw fail("version-changed", 409);
  const statements = [];
  if (ready)
    statements.push(
      db
        .prepare(
          "INSERT INTO ai_room_settings(user_id,room,ready_version) SELECT ?,?,? WHERE " +
            versionSQL +
            "=? AND " +
            guard +
            " ON CONFLICT(user_id,room) DO UPDATE SET ready_version=excluded.ready_version WHERE enabled=1",
        )
        .bind(user, room, version, user, user, version, user, room, generation),
    );
  else {
    if (
      !Array.isArray(body.upserts) ||
      !Array.isArray(body.deletes) ||
      body.upserts.length + body.deletes.length > 80
    )
      throw fail("batch");
    for (const { id, sig, rec } of body.upserts) {
      if (typeof id !== "string" || !id || id.length > 240 || !/^[0-9a-f]{64}$/.test(sig) || rec?.id !== id)
        throw fail("record");
      const { id: recordId, ...fields } = rec;
      const clean = Object.keys(fields).length ? recordFields(fields) : {};
      if (!clean) throw fail("record");
      statements.push(
        db
          .prepare(
            "INSERT INTO ai_records(user_id,room,id,sig,body) SELECT ?,?,?,?,? WHERE " +
              versionSQL +
              "=? AND " +
              guard +
              " ON CONFLICT(user_id,room,id) DO UPDATE SET sig=excluded.sig,body=excluded.body",
          )
          .bind(
            user,
            room,
            id,
            sig,
            JSON.stringify({ id: recordId, ...clean }),
            user,
            user,
            version,
            user,
            room,
            generation,
          ),
      );
    }
    for (const id of body.deletes) {
      if (typeof id !== "string" || id.length > 240) throw fail("record");
      statements.push(
        db
          .prepare(
            "DELETE FROM ai_records WHERE user_id=? AND room=? AND id=? AND " +
              versionSQL +
              "=? AND " +
              guard,
          )
          .bind(user, room, id, user, user, version, user, room, generation),
      );
    }
  }
  if (statements.length) await db.batch(statements);
  return { ok: true };
}
export async function listChanges(db, user, { connection = null, rooms = roomNames, limit = 60 } = {}) {
  if (!rooms.length) return [];
  const { results } = await db
    .prepare(
      `SELECT o.seq,o.conn_name AS connection,o.conn_id AS connId,o.tool,o.room,o.rec_id AS id,o.summary,o.status,o.undo_of AS undoOf,o.created_at AS createdAt,o.applied_at AS appliedAt,
    (SELECT u.seq FROM ai_ops u WHERE u.user_id=o.user_id AND u.undo_of=o.seq AND u.status!='cancelled') AS undoneBy
    FROM ai_ops o WHERE o.user_id=? AND (? IS NULL OR o.conn_id=?) AND o.room IN (${rooms.map(() => "?").join(",")}) ORDER BY o.seq DESC LIMIT ?`,
    )
    .bind(user, connection, connection, ...rooms, limit)
    .all();
  return results;
}
export async function queue(db, user, conn, { tool, room, id, op, undoOf = null }) {
  const guard =
    conn.id === "app"
      ? "g.enabled=1 AND " + memberCheck("g.user_id", "g.room")
      : liveGrant("g", "write", "?");
  const permit = conn.id === "app" ? [] : [conn.id];
  const stamp = crypto.randomUUID();
  const summary =
    ROOMS[room].label +
    " · " +
    ({ create_record: "Nový záznam", update_record: "Úprava záznamu", change_undo: "Vrácení změny" }[
      tool
    ] || tool);
  const [insert, result] = await db.batch([
    db
      .prepare(
        "INSERT INTO ai_ops(user_id,conn_id,conn_name,tool,room,rec_id,summary,op,undo_of,created_at,receipt) SELECT ?,?,?,?,?,?,?,?,?,?,? FROM ai_room_settings g WHERE g.user_id=? AND g.room=? AND " +
          guard +
          " ON CONFLICT DO NOTHING",
      )
      .bind(
        user,
        conn.id,
        conn.name,
        tool,
        room,
        id,
        summary,
        JSON.stringify(op),
        undoOf,
        Date.now(),
        stamp,
        user,
        room,
        ...permit,
      ),
    db.prepare("SELECT seq FROM ai_ops WHERE receipt=? AND user_id=?").bind(stamp, user),
  ]);
  if (insert.success && result.results[0])
    return { ok: true, seq: result.results[0].seq, id, status: "pending" };
  if (
    undoOf &&
    (await db
      .prepare("SELECT seq FROM ai_ops WHERE user_id=? AND undo_of=? AND status!='cancelled'")
      .bind(user, undoOf)
      .first())
  )
    return { ok: true, already: true };
  throw fail("queue", 409);
}
export async function pull(db, user, after) {
  const state = await roomState(db, user);
  const { results } = await db
    .prepare(
      `SELECT o.seq,o.room,o.op,o.created_at AS createdAt,o.conn_id,c.perms,c.revoked_at FROM ai_ops o LEFT JOIN ai_connections c ON c.user_id=o.user_id AND c.id=o.conn_id
    WHERE o.user_id=? AND o.status='pending' ORDER BY o.seq LIMIT 100`,
    )
    .bind(user)
    .all();
  const ops = results
    .filter(
      (r) =>
        r.seq > after &&
        state.rooms[r.room] &&
        (r.conn_id === "app" || (r.revoked_at == null && parsed(r.perms, {})[r.room] === "write")),
    )
    .map((r) => ({ seq: r.seq, room: r.room, createdAt: r.createdAt, op: parsed(r.op, {}) }));
  return {
    ok: true,
    active: state.active || ops.length > 0,
    rooms: state.shared,
    ready: state.ready,
    generations: state.generations,
    version: await versionOf(db, user),
    ops,
    awaiting: results.filter((r) => r.seq <= after).map((r) => r.seq),
  };
}
export async function ack(db, user, { results }) {
  if (!Array.isArray(results) || results.length > 150) throw fail("ack");
  const st = results.map((r) => {
    if (!Number.isSafeInteger(r?.seq) || !["applied", "skipped", "invalid"].includes(r.status))
      throw fail("ack");
    return db
      .prepare("UPDATE ai_ops SET status=?,applied_at=? WHERE user_id=? AND seq=? AND status='pending'")
      .bind(r.status, Date.now(), user, r.seq);
  });
  if (st.length) await db.batch(st);
  return { ok: true };
}
export async function undo(db, user, conn, seq) {
  const row = await db
    .prepare("SELECT * FROM ai_ops WHERE user_id=? AND seq=?")
    .bind(user, Number(seq) || 0)
    .first();
  if (!row || (conn.id !== "app" && conn.id !== row.conn_id)) throw fail("missing", 404);
  const state = await roomState(db, user);
  if (!state.rooms[row.room] || (conn.id !== "app" && conn.perms[row.room] !== "write"))
    throw fail("room-disabled", 403);
  if (row.undo_of) throw fail("undo-unavailable", 409);
  if (row.status === "cancelled") return { ok: true, already: true };
  // Always enqueue the inverse, including for a pending operation. A browser
  // may already have fetched the original just before pressing Undo.
  if (!["applied", "pending"].includes(row.status)) throw fail("undo-unavailable", 409);
  const old = parsed(row.op, {});
  const op =
    old.type === "add"
      ? { type: "undo-add", id: old.id, before: old.after }
      : { type: "patch", id: old.id, before: old.after, after: old.before };
  return queue(db, user, conn, {
    tool: "change_undo",
    room: row.room,
    id: row.rec_id,
    op,
    undoOf: row.seq,
  });
}
