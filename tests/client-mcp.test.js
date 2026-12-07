import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/index.js";
import { makeEnv, req } from "./helpers/env.js";
import { authenticate, roomState, mirror, queue, createConnection } from "../worker/mcp/store.js";
import { callTool } from "../worker/mcp/actions.js";
import { roomRecords } from "../src/ai/rooms.js";
import { replay } from "../src/ai/ops.js";
import { startClientAiBridge } from "../src/ai/bridge.js";

const a = "anna@example.test",
  b = "boris@example.test";
const request = (env, path, email, body, headers) =>
  worker.fetch(req(path, { email, headers, ...(body === undefined ? {} : { method: "POST", body }) }), env);
async function setup(env, email, perms, modules = ["zapisnik", "denik", "spolu"]) {
  const join = await request(env, "/api/join", email, { word: "otevri se" });
  assert.equal(join.status, 200);
  const { user_id: user } = await env.DB.prepare("SELECT user_id FROM members WHERE email=?")
    .bind(email)
    .first();
  await env.DB.prepare("UPDATE members SET modules=? WHERE user_id=?")
    .bind(JSON.stringify(modules), user)
    .run();
  const response = await request(env, "/api/ai/admin/connections", email, { name: "Claude", perms });
  assert.equal(response.status, 200);
  const { connection } = await response.json();
  return { ...connection, user, verified: await authenticate(env.DB, connection.token) };
}
async function publish(env, actor, room, text) {
  const { generations } = await roomState(env.DB, actor.user);
  const data = { room, version: 0, generation: generations[room] };
  await mirror(env.DB, actor.user, {
    ...data,
    upserts: [{ id: "same-id", sig: "a".repeat(64), rec: { id: "same-id", title: text, text } }],
    deletes: [],
  });
  await mirror(env.DB, actor.user, data, true);
  return data;
}

test("only the exact MCP route accepts bearer credentials; client admin requires verified membership and origin", async () => {
  const env = makeEnv();
  for (const path of ["/api/mcp", "/api/mcp/child", "/api/ai/admin"])
    assert.equal((await request(env, path)).status, 401);
  assert.equal((await request(env, "/api/ai/admin", a)).status, 403);
  const first = await setup(env, a, { zapisnik: "write" }, ["spolu", "zapisnik"]);
  const admin = await (await request(env, "/api/ai/admin", a)).json();
  assert.deepEqual(
    admin.roomDefs.map((r) => r.name),
    ["zapisnik"],
  );
  assert.equal(admin.connections[0].perms.denik, "none");
  assert.ok(!JSON.stringify(admin).includes(first.token));
  assert.equal(
    (
      await request(
        env,
        "/api/ai/admin/connections",
        a,
        { name: "other" },
        { Origin: "https://other.invalid" },
      )
    ).status,
    403,
  );
  const stored = await env.DB.prepare("SELECT token_hash FROM ai_connections").first();
  assert.ok(stored.token_hash && stored.token_hash !== first.token);
});

test("identical record IDs remain tenant-scoped for read/search/update/revoke/undo", async () => {
  const env = makeEnv(),
    A = await setup(env, a, { zapisnik: "write" }),
    B = await setup(env, b, { zapisnik: "read" });
  await publish(env, A, "zapisnik", "private-A");
  await publish(env, B, "zapisnik", "private-B");
  const tool = (c, name, args) => callTool(env.DB, c.verified, name, args);
  const args = { room: "zapisnik", id: "same-id" };
  assert.equal((await tool(B, "read_record", args)).record.text, "private-B");
  assert.deepEqual((await tool(B, "search", { query: "private-A" })).records, []);
  assert.equal((await tool(A, "list_records", args)).records[0].title, "private-A");
  await assert.rejects(tool(A, "read_record", { room: "spolu", id: "x" }), { code: "room-disabled" });
  await assert.rejects(tool(B, "update_record", { ...args, fields: { text: "x" } }), { code: "read-only" });
  const pending = await tool(A, "update_record", { ...args, fields: { text: "edited" } });
  const pulled = await (await request(env, "/api/ai/bridge", a)).json();
  assert.equal(pulled.ops[0].op.before.text, "private-A");
  assert.equal((await (await request(env, "/api/ai/bridge", b)).json()).ops.length, 0);
  assert.equal((await request(env, "/api/ai/admin/connections/" + A.id, b, { revoke: true })).status, 404);
  assert.equal((await request(env, "/api/ai/admin/undo", b, { seq: pending.seq })).status, 404);
  assert.equal(
    (await request(env, "/api/ai/bridge/ack", a, { results: [{ seq: pending.seq, status: "applied" }] }))
      .status,
    200,
  );
  const inverse = await tool(A, "change_undo", { seq: pending.seq });
  assert.ok(inverse.seq > pending.seq);
  assert.equal((await tool(A, "change_undo", { seq: pending.seq })).already, true);
  assert.deepEqual((await tool(B, "changes_list", {})).changes, []);
});

test("revoke, module disable, account removal and revoke/re-enable invalidate pending work, stale mirrors and old keys", async () => {
  const env = makeEnv(),
    A = await setup(env, a, { zapisnik: "write" }),
    user = A.user;
  const snapshot = await publish(env, A, "zapisnik", "private"),
    data = { ...snapshot, upserts: [], deletes: [] };
  const action = {
    tool: "create_record",
    room: "zapisnik",
    id: "x",
    op: { type: "add", id: "x", after: { text: "pending" } },
  };
  await queue(env.DB, user, A.verified, action);
  await env.DB.prepare("UPDATE members SET modules='[]' WHERE user_id=?").bind(user).run();
  assert.equal((await env.DB.prepare("SELECT status FROM ai_ops").first()).status, "cancelled");
  assert.equal((await env.DB.prepare("SELECT count(*) n FROM ai_records").first()).n, 0);
  await env.DB.prepare("UPDATE members SET modules='[\"zapisnik\"]' WHERE user_id=?").bind(user).run();
  await assert.rejects(mirror(env.DB, user, data, true), { code: "version-changed" });
  await request(env, "/api/ai/admin/connections/" + A.id, a, { revoke: true });
  assert.equal(await authenticate(env.DB, A.token), null);
  await assert.rejects(queue(env.DB, user, A.verified, action));
  assert.equal(
    (await request(env, "/api/mcp", undefined, {}, { Authorization: "Bearer " + A.token })).status,
    401,
  );
  const C = await createConnection(env.DB, user, { name: "other", perms: { zapisnik: "write" } });
  await env.DB.prepare("INSERT INTO client_access_revocations VALUES(?,1)").bind(user).run();
  await assert.rejects(createConnection(env.DB, user, { name: "blocked" }));
  assert.equal((await request(env, "/api/ai/admin", a)).status, 403);
  await env.DB.prepare("UPDATE client_access_revocations SET blocked=0 WHERE user_id=?").bind(user).run();
  assert.equal(await authenticate(env.DB, C.token), null);
  const D = await createConnection(env.DB, user, { name: "last" });
  await env.DB.prepare("DELETE FROM members WHERE user_id=?").bind(user).run();
  await request(env, "/api/join", a, { word: "otevri se" });
  assert.equal(await authenticate(env.DB, D.token), null);
});

test("cloud changes invalidate old mirrors; locked entries, files and shared collections never enter them", async () => {
  const env = makeEnv(),
    A = await setup(env, a, { zapisnik: "read" });
  await publish(env, A, "zapisnik", "old private preview");
  const coll = {
    notebook: [
      { id: "private", text: "locked", zamek: true },
      { id: "open", text: "hello", att: [{ secret: "secret" }], other: "hidden" },
    ],
    journal: [{ id: "x", text: "journal" }],
    together: [{ id: "y", text: "partner" }],
  };
  assert.deepEqual(roomRecords(coll, "zapisnik"), [{ id: "open", text: "hello" }]);
  assert.deepEqual(roomRecords(coll, "spolu"), []);
  await env.DB.prepare("INSERT INTO state(user_id,doc,version,updated_at) VALUES(?,?,?,?)")
    .bind(A.user, JSON.stringify({ coll }), 1, Date.now())
    .run();
  await assert.rejects(callTool(env.DB, A.verified, "list_records", { room: "zapisnik" }), {
    code: "open-app-to-sync",
  });
  await assert.rejects(callTool(env.DB, A.verified, "read_record", { room: "zapisnik", id: "same-id" }), {
    code: "open-app-to-sync",
  });
  assert.deepEqual((await callTool(env.DB, A.verified, "search", { query: "private" })).records, []);
});

test("replay preserves concurrent edits, accounts for skipped writes, and undo uses the app trash", () => {
  const original = {
    notebook: [
      { id: "mine", text: "mine", att: ["file"] },
      { id: "locked", text: "locked", zamek: true },
    ],
  };
  const op = (seq, id, before, after) => ({
    seq,
    room: "zapisnik",
    createdAt: 100,
    op: { id, type: "patch", before: { text: before }, after: { text: after } },
  });
  const rows = [
    op(1, "mine", "old", "no"),
    op(2, "locked", "locked", "no"),
    op(3, "mine", "mine", "yes"),
    { seq: 4, room: "spolu", op: { type: "add", id: "bad", after: { text: "no" } } },
    { seq: 5, room: "zapisnik", op: { type: "add", id: "new", after: { title: "note" } } },
  ];
  const out = replay(original, rows, () => true);
  assert.equal(out.notebook[1].text, "yes");
  assert.deepEqual(out.notebook[1].att, ["file"]);
  assert.equal(out.notebook[2].text, "locked");
  assert.deepEqual(
    out.tmAiReceipts.map((x) => x.status),
    ["skipped", "skipped", "applied", "skipped", "applied"],
  );
  assert.equal(
    replay(out, rows, () => true),
    out,
  );
  const undone = replay(
    out,
    [
      {
        seq: 6,
        room: "zapisnik",
        createdAt: 101,
        op: { type: "undo-add", id: "new", before: { title: "note" } },
      },
    ],
    () => true,
  );
  assert.equal(undone.trash[0].data.id, "new");
  assert.equal(undone.trash[0].entryKind, "notebook");
});

test("completed AI journal entries survive replay, leave drafts intact and use ordinary undo", () => {
  const draft = { id: "mine", date: "2026-12-07", text: "still writing" };
  const fields = { title: "From my assistant", date: draft.date };
  const add = { seq: 1, room: "denik", op: { type: "add", id: "new", after: fields } };
  const forged = { seq: 2, room: "denik", op: { type: "add", id: "other", after: { ...fields, committed: false } } };
  const updated = replay({ journal: [draft] }, [add, forged]);
  assert.deepEqual(updated.journal, [{ id: "new", ...fields, committed: true }, draft]);
  assert.deepEqual(updated.tmAiReceipts.map(row => row.status), ["applied", "skipped"]);
  const reopened = JSON.parse(JSON.stringify(updated));
  assert.equal(replay(reopened, [add]), reopened);
  const undo = { seq: 3, room: "denik", op: { type: "undo-add", id: "new", before: fields } };
  const undone = replay(reopened, [undo]);
  assert.deepEqual(undone.journal, [draft]);
  assert.equal(undone.trash[0].data.committed, true);
});

test("switching accounts while pull is in flight cannot upload former content or apply queued writes", async () => {
  const win = new EventTarget(),
    doc = new EventTarget();
  let resolvePull,
    started,
    current = true;
  const urls = [];
  const began = new Promise((resolve) => {
    started = resolve;
  });
  Object.assign(win, { setTimeout, clearTimeout, setInterval, clearInterval });
  const stop = startClientAiBridge(
    {
      fetcher: async (path) => {
        urls.push(path);
        started();
        return new Promise((resolve) => {
          resolvePull = resolve;
        });
      },
      current: () => current,
      available: () => true,
      synced: () => true,
      latest: async () => true,
      view: () => ({ notebook: [{ id: "A", text: "former" }] }),
      persist: () => assert.fail("cross-account write"),
    },
    { win, doc, delay: 0, period: 60_000 },
  );
  await began;
  current = false;
  resolvePull(Response.json({ ok: true, active: true, ops: [{ seq: 1 }], rooms: { zapisnik: true } }));
  await new Promise((resolve) => setTimeout(resolve, 10));
  stop();
  assert.equal(urls.length, 1);
});
