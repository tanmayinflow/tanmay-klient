import { boundedRequestText } from "../../src/shared/product/boundedRequestText.js";
import { ROOMS } from "../../src/ai/rooms.js";
import { handleOAuthConsent } from "./consent.js";
import { oauthChallenge, oauthResourceMetadata, oauthToken } from "./oauth.js";
import {
  ack,
  authenticate,
  changeConnection,
  connections,
  createConnection,
  oauthConnectionStatement,
  ensureAi,
  fail,
  listChanges,
  mirror,
  pull,
  roomState,
  setRooms,
  sigs,
  undo,
} from "./store.js";
const reply = (body, status = 200, headers = {}) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", ...headers },
  });
async function read(request, max) {
  const text = await boundedRequestText(request, max);
  if (text == null) throw fail("too-large", 413);
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw fail("bad-json");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw fail("bad-json");
  return body;
}

export async function handleMcp(request, env) {
  const url = new URL(request.url);
  const operation = url.searchParams.get("oauth");
  if (operation === "resource") {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return reply({ error: "method_not_allowed" }, 405, { Allow: "GET, HEAD" });
    }
    const response = reply(oauthResourceMetadata(url.origin));
    return request.method === "HEAD" ? new Response(null, response) : response;
  }
  if (operation === "token") return oauthToken(request, env.DB);
  if (operation !== null) return reply({ error: "not_found" }, 404);
  const token = /^Bearer (\S+)$/i.exec(request.headers.get("Authorization") || "")?.[1] || "";
  const conn = await authenticate(env.DB, token, url.origin);
  if (!conn)
    return reply({ error: "unauthorized" }, 401, {
      "WWW-Authenticate": oauthChallenge(url.origin),
    });
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return reply({ error: "origin" }, 403);
  let parsed;
  if (request.method === "POST") {
    try {
      parsed = await read(request, 350_000);
    } catch (e) {
      return reply({ jsonrpc: "2.0", error: { code: -32700, message: e.code }, id: null }, e.status || 400);
    }
  }
  const [{ createMcpHandler }, { buildServer }] = await Promise.all([
    import("@modelcontextprotocol/server"),
    import("./tools.js"),
  ]);
  const only = parsed?.method === "tools/call" ? parsed.params?.name : null;
  const handler = createMcpHandler(() => buildServer(env.DB, conn, only));
  const result = await handler.fetch(request, {
    authInfo: { token: "", clientId: conn.id, scopes: [] },
    ...(parsed ? { parsedBody: parsed } : {}),
  });
  const out = new Response(result.body, result);
  out.headers.set("Cache-Control", "private, no-store");
  return out;
}

export async function handleClientAi(request, env, user, url) {
  const path = url.pathname.slice("/api/ai/".length),
    method = request.method,
    db = env.DB;
  try {
    if (!["GET", "POST"].includes(method)) throw fail("method", 405);
    if (method === "POST" && request.headers.get("Origin") !== url.origin) throw fail("origin", 403);
    await ensureAi(db);
    if (path === "oauth/authorize") {
      const { definitions, rooms } = await roomState(db, user);
      return handleOAuthConsent(request, db, {
        userId: user,
        accountLabel: request.headers.get("cf-access-authenticated-user-email")?.trim().toLowerCase(),
        rooms: definitions.filter((name) => rooms[name]).map((name) => ({ name, label: ROOMS[name].label })),
        connectionStatement: (id, perms) => oauthConnectionStatement(db, user, id, perms),
      });
    }
    if (method === "GET") {
      if (path === "admin") {
        const [state, items, changes] = await Promise.all([
          roomState(db, user),
          connections(db, user),
          listChanges(db, user),
        ]);
        return reply({
          ok: true,
          connections: items,
          rooms: state.rooms,
          roomDefs: state.definitions.map((name) => ({ name, label: ROOMS[name].label, group: "own" })),
          groups: { own: "Moje místnosti" },
          changes,
          endpoint: url.origin + "/api/mcp",
        });
      }
      if (path === "bridge") return reply(await pull(db, user, Number(url.searchParams.get("after")) || 0));
      if (path === "bridge/sigs")
        return reply({ ok: true, sigs: await sigs(db, user, url.searchParams.get("room")) });
    } else {
      const body = await read(request, path === "bridge/mirror" ? 600_000 : 64_000);
      if (path === "admin/connections")
        return reply({ ok: true, connection: await createConnection(db, user, body) });
      if (/^admin\/connections\/[^/]+$/.test(path))
        return reply({
          ok: true,
          connection: await changeConnection(db, user, path.split("/").pop(), body),
        });
      if (path === "admin/rooms") return reply({ ok: true, rooms: await setRooms(db, user, body.rooms) });
      if (path === "admin/undo")
        return reply(await undo(db, user, { id: "app", name: "Aplikace" }, body.seq));
      if (path === "bridge/mirror" || path === "bridge/ready")
        return reply(await mirror(db, user, body, path === "bridge/ready"));
      if (path === "bridge/ack") return reply(await ack(db, user, body));
    }
    throw fail("missing", 404);
  } catch (e) {
    if (e.code && e.status) return reply({ ok: false, code: e.code }, e.status);
    throw e;
  }
}
