import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import worker from "../worker/index.js";
import { oauthServerMetadata } from "../worker/mcp/oauth.js";
import { makeEnv, req } from "./helpers/env.js";

const email = "oauth-fixture@example.test";
const otherEmail = "second-fixture@example.test";
const origin = new URL(req("/").url).origin;
const endpoint = origin + "/api/mcp";
const clientId = "https://chatgpt.com/oauth/client.json";
const redirectUri = "https://chatgpt.com/connector_platform_oauth_redirect";
const admin = "/api/ai/admin";
const consentPath = "/api/ai/oauth/authorize";

function setup(t) {
  const env = makeEnv({ OWNER_EMAIL: email });
  t.mock.method(globalThis, "fetch", async (input) => {
    const url = typeof input === "string" ? input : input.url ?? input.href;
    assert.equal(url, clientId, "only the pinned ChatGPT public metadata is requested");
    return Response.json({
      client_id: clientId,
      redirect_uris: [redirectUri],
      token_endpoint_auth_methods_supported: ["none"],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    });
  });
  const app = (path, options) => worker.fetch(req(path, options), env);
  return { env, app };
}

function authorization() {
  const verifier = randomBytes(32).toString("base64url");
  const parameters = new URLSearchParams({
    response_type: "code", client_id: clientId, redirect_uri: redirectUri,
    scope: "mcp offline_access", state: randomBytes(16).toString("hex"),
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    resource: endpoint,
  });
  return { verifier, parameters, path: consentPath + "?" + parameters };
}

async function consentForm(app, path, account = email) {
  const response = await app(path, { email: account });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/html/);
  const html = await response.text();
  const csrfInput = html.match(/<input\b[^>]*\bname="csrf"[^>]*>/i)?.[0];
  const csrf = csrfInput?.match(/\bvalue="([^"]+)"/i)?.[1];
  assert.ok(csrf, "the rendered consent carries its CSRF value");
  const cookie = response.headers.getSetCookie().map((entry) => entry.split(";", 1)[0]).join("; ");
  assert.ok(cookie);
  return { csrf, cookie };
}

function submit(app, path, form, decision, options = {}) {
  const { account = email, room = "read", csrf = form.csrf, originHeader = origin } = options;
  return app(path, {
    email: account, method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: form.cookie, Origin: originHeader },
    body: new URLSearchParams({ decision, csrf, room_zapisnik: room }).toString(),
  });
}

async function authorize(app, account = email) {
  const auth = authorization();
  const form = await consentForm(app, auth.path, account);
  const response = await submit(app, auth.path, form, "allow", { account });
  assert.ok([302, 303].includes(response.status), "approval redirects to ChatGPT, status " + response.status);
  const location = new URL(response.headers.get("location"));
  assert.equal(location.origin + location.pathname, redirectUri);
  assert.equal(location.searchParams.get("state"), auth.parameters.get("state"));
  assert.equal(location.searchParams.get("iss"), origin);
  assert.ok(location.searchParams.get("code"));
  return {
    grant_type: "authorization_code", client_id: clientId, redirect_uri: redirectUri,
    resource: endpoint, code: location.searchParams.get("code"), code_verifier: auth.verifier,
  };
}

function token(app, fields) {
  return app("/api/mcp?oauth=token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  });
}

async function mcp(app, bearer, method = "tools/list", params = {}) {
  return app("/api/mcp", {
    method: "POST", headers: {
      Accept: "application/json, text/event-stream", "Content-Type": "application/json",
      ...(bearer ? { Authorization: "Bearer " + bearer } : {}),
    }, body: { jsonrpc: "2.0", id: 1, method, params },
  });
}

test("unknown OAuth credentials return invalid_grant before the first client connects", async (t) => {
  const { app, env } = setup(t);
  const fields = {
    grant_type: "authorization_code", client_id: clientId, redirect_uri: redirectUri,
    resource: endpoint, code: "tmoc_" + randomBytes(32).toString("base64url"), code_verifier: authorization().verifier,
  };
  const refresh = { grant_type: "refresh_token", client_id: clientId, refresh_token: "tmor_" + randomBytes(32).toString("base64url") };
  for (const grant of [fields, refresh]) {
    const response = await token(app, grant);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "invalid_grant" });
  }
  assert.equal(await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name GLOB 'ai_*'").first(), null);
  await prepareAccount(app, email);
  const valid = await authorize(app);
  assert.equal((await token(app, valid)).status, 200);

  // An older public request could have created only the OAuth tables.
  await env.DB.prepare("DROP TABLE ai_connections").run();
  const coldEnv = { ...env, DB: { ...env.DB } };
  const partial = await token((path, options) => worker.fetch(req(path, options), coldEnv), fields);
  assert.equal(partial.status, 400);
  assert.equal((await partial.json()).error, "invalid_grant");
});

test("ChatGPT can discover the issuer and exact MCP resource before signing in", async (t) => {
  const { app } = setup(t);
  const unauthorized = await mcp(app);
  assert.equal(unauthorized.status, 401);
  const advertised = unauthorized.headers.get("www-authenticate").match(/resource_metadata="([^"]+)"/)?.[1];
  assert.equal(advertised, endpoint + "?oauth=resource");
  const resource = await (await app("/api/mcp?oauth=resource")).json();
  assert.equal(resource.resource, endpoint);
  assert.deepEqual(resource.authorization_servers, [origin]);
  const productionOrigin = "https://klient.tanmaypractice.com";
  const server = JSON.parse(await readFile(new URL("../public/.well-known/oauth-authorization-server", import.meta.url), "utf8"));
  const headers = await readFile(new URL("../public/_headers", import.meta.url), "utf8");
  assert.match(headers, /^\/\.well-known\/oauth-authorization-server\r?\n[ \t]+Content-Type:[ \t]*application\/json\b/im);
  assert.deepEqual(server, oauthServerMetadata(productionOrigin));
  assert.equal(server.issuer, productionOrigin);
  assert.equal(server.authorization_endpoint, productionOrigin + consentPath);
  assert.equal(server.token_endpoint, productionOrigin + "/api/mcp?oauth=token");
  assert.equal(server.client_id_metadata_document_supported, true);
  assert.equal(server.authorization_response_iss_parameter_supported, true);
  assert.deepEqual(server.code_challenge_methods_supported, ["S256"]);
  assert.ok(server.token_endpoint_auth_methods_supported.includes("none"));
  assert.equal((await app(authorization().path)).status, 401);
});

test("consent requires a signed-in user and same-origin approval; denial creates no connection", async (t) => {
  const { app } = setup(t);
  await prepareAccount(app, email);
  const auth = authorization();
  for (const [field, value] of [
    ["redirect_uri", "https://unrelated.example.test/return"],
    ["client_id", "https://unrelated.example.test/client.json"],
    ["resource", origin + "/api/state"],
    ["code_challenge_method", "plain"],
  ]) {
    const params = new URLSearchParams(auth.parameters);
    params.set(field, value);
    const invalid = await app(consentPath + "?" + params, { email });
    assert.ok(invalid.status >= 400 && invalid.status < 500, field);
    assert.equal(invalid.headers.get("location"), null);
  }
  const form = await consentForm(app, auth.path);
  assert.equal((await submit(app, auth.path, form, "allow", { originHeader: "https://unrelated.example.test" })).status, 403);
  assert.equal((await submit(app, auth.path, form, "allow", { csrf: "incorrect" })).status, 403);
  const declined = await submit(app, auth.path, form, "deny");
  assert.ok([302, 303].includes(declined.status));
  const destination = new URL(declined.headers.get("location"));
  assert.equal(destination.searchParams.get("error"), "access_denied");
  assert.equal(destination.searchParams.get("state"), auth.parameters.get("state"));
  assert.ok(!destination.searchParams.has("code"));
  assert.deepEqual((await (await app(admin, { email })).json()).connections, []);
});

test("two exchanges cannot redeem the same code and replay invalidates the first credential", async (t) => {
  const { app } = setup(t);
  await prepareAccount(app, email);
  const grant = await authorize(app);
  const attempts = await Promise.all([token(app, grant), token(app, grant)]);
  assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 400]);
  const first = await attempts.find((r) => r.ok).json();
  assert.equal((await mcp(app, first.access_token)).status, 401);
});

test("ChatGPT PKCE exchange is room-scoped, refreshable and revocable", async (t) => {
  const { app } = setup(t);
  await prepareAccount(app, email);
  const grant = await authorize(app);
  for (const wrong of [
    { client_id: "different-client" },
    { resource: origin + "/api/state" },
    { code_verifier: randomBytes(32).toString("base64url") },
    { redirect_uri: redirectUri + "/different" },
  ]) {
    const response = await token(app, { ...grant, ...wrong });
    assert.ok(response.status >= 400 && response.status < 500);
    assert.ok((await response.json()).error);
  }
  const valid = await token(app, grant);
  assert.equal(valid.status, 200);
  const first = await valid.json();
  assert.ok(first.expires_in > 0);
  assert.match(first.token_type, /^bearer$/i);
  assert.ok(first.refresh_token && first.access_token);
  const connections = (await (await app(admin, { email })).json()).connections;
  assert.equal(connections.length, 1);
  assert.equal(connections[0].name, "ChatGPT");
  assert.equal(connections[0].perms.zapisnik, "read");
  assert.ok(!Object.entries(connections[0].perms).some(([room, permission]) => room !== "zapisnik" && ["read", "write"].includes(permission)));
  assert.equal((await mcp(app, first.access_token)).status, 200);

  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  t.mock.timers.tick(first.expires_in * 1000 + 1);
  assert.equal((await mcp(app, first.access_token)).status, 401);
  const refresh = { grant_type: "refresh_token", client_id: clientId, refresh_token: first.refresh_token };
  assert.ok(!(await token(app, { ...refresh, resource: origin + "/api/state" })).ok);
  const next = await token(app, refresh);
  assert.equal(next.status, 200);
  const second = await next.json();
  assert.notEqual(second.refresh_token, first.refresh_token);
  assert.equal((await mcp(app, second.access_token)).status, 200);
  const revoked = await app(admin + "/connections/" + connections[0].id, { email, method: "POST", body: { revoke: true } });
  assert.equal(revoked.status, 200);
  assert.equal((await mcp(app, second.access_token)).status, 401);
  assert.equal((await token(app, { ...refresh, refresh_token: second.refresh_token })).status, 400);
});

test("reusing a rotated refresh credential invalidates its family but preserves separate connections", async (t) => {
  const { app } = setup(t);
  await prepareAccount(app, email);
  const legacy = await app(admin + "/connections", { email, method: "POST", body: { name: "Claude", perms: { zapisnik: "read" } } });
  const legacyKey = (await legacy.json()).connection.token;
  const grant = await authorize(app);
  const { refresh_token } = await (await token(app, grant)).json();
  const refresh = { grant_type: "refresh_token", client_id: clientId, refresh_token };
  const rotated = await (await token(app, refresh)).json();
  assert.equal((await mcp(app, rotated.access_token)).status, 200);
  assert.equal((await token(app, refresh)).status, 400);
  assert.equal((await mcp(app, rotated.access_token)).status, 401);
  assert.equal((await token(app, { ...refresh, refresh_token: rotated.refresh_token })).status, 400);
  assert.equal((await mcp(app, legacyKey)).status, 200);
});

async function prepareAccount(app, account) {
  await app("/api/me", { email: account });
  assert.equal((await app("/api/join", { email: account, method: "POST", body: { word: "otevri se" } })).status, 200);
  const modules = ["zapisnik"];
  const saved = await app("/api/state", {
    email: account, method: "PUT", body: { doc: { coll: { modules, notebook: [] }, edits: {} }, modules },
  });
  assert.equal(saved.status, 200);
}

test("each client manages and uses only their own approved connection", async (t) => {
  const { app } = setup(t);
  await prepareAccount(app, email);
  await prepareAccount(app, otherEmail);
  const pending = authorization();
  const consent = await consentForm(app, pending.path, email);
  assert.equal((await submit(app, pending.path, consent, "allow", { account: otherEmail })).status, 403);
  const grant = await authorize(app);
  const credentials = await (await token(app, grant)).json();
  const first = (await (await app(admin, { email })).json()).connections[0];
  const otherState = await (await app(admin, { email: otherEmail })).json();
  assert.deepEqual(otherState.connections, []);
  const crossAccount = await app(admin + "/connections/" + first.id, {
    email: otherEmail, method: "POST", body: { revoke: true },
  });
  assert.equal(crossAccount.status, 404);
  assert.equal((await mcp(app, credentials.access_token)).status, 200);
  await app(admin + "/rooms", { email: otherEmail, method: "POST", body: { rooms: { zapisnik: false } } });
  const result = await mcp(app, credentials.access_token, "tools/call", { name: "app_overview", arguments: {} });
  assert.equal(result.status, 200);
  const text = await result.text();
  const reply = result.headers.get("content-type")?.includes("event-stream")
    ? JSON.parse(text.split("\n").find((line) => line.startsWith("data: ")).slice(6)) : JSON.parse(text);
  assert.deepEqual(JSON.parse(reply.result.content[0].text).rooms.map(({ room, permission }) => ({ room, permission })),
    [{ room: "zapisnik", permission: "read" }]);
  assert.equal((await app(admin + "/connections/" + first.id, { email, method: "POST", body: { revoke: true } })).status, 200);
  assert.equal((await mcp(app, credentials.access_token)).status, 401);
});

test("removing a client account immediately ends its authenticated MCP access", async (t) => {
  const { app, env } = setup(t);
  await prepareAccount(app, email);
  const grant = await authorize(app);
  const credentials = await (await token(app, grant)).json();
  assert.equal((await mcp(app, credentials.access_token)).status, 200);
  const member = await env.DB.prepare("SELECT user_id FROM members WHERE email=?").bind(email).first();
  await env.DB.prepare("INSERT INTO client_access_revocations VALUES(?,1)").bind(member.user_id).run();
  assert.equal((await mcp(app, credentials.access_token)).status, 401);
  assert.equal((await app(authorization().path, { email })).status, 403);
  assert.equal((await token(app, { grant_type: "refresh_token", client_id: clientId, refresh_token: credentials.refresh_token })).status, 400);
});
