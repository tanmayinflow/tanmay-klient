import { boundedRequestText } from "../../src/shared/product/boundedRequestText.js";

const CLIENT = "https://chatgpt.com/oauth/client.json";
const CALLBACK = "https://chatgpt.com/connector_platform_oauth_redirect";
const MCP_SCOPE = "mcp";
const SCOPES = [MCP_SCOPE, "offline_access"];
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const ACCESS_SECONDS = 3600;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const VERIFIER_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/;

const resourceURL = (origin) => origin + "/api/mcp";
const secureOrigin = (origin) => {
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.origin !== origin) throw oauthError("invalid_request");
  return origin;
};

function oauthError(code, status = 400) {
  return Object.assign(new Error(code), { code, status });
}

export function oauthResourceMetadata(origin) {
  secureOrigin(origin);
  return {
    resource: resourceURL(origin),
    resource_name: "Tanmay Practice",
    authorization_servers: [origin],
    scopes_supported: [MCP_SCOPE],
    bearer_methods_supported: ["header"],
  };
}

export function oauthServerMetadata(origin) {
  secureOrigin(origin);
  return {
    issuer: origin,
    authorization_endpoint: origin + "/api/ai/oauth/authorize",
    token_endpoint: resourceURL(origin) + "?oauth=token",
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    authorization_response_iss_parameter_supported: true,
    client_id_metadata_document_supported: true,
    scopes_supported: SCOPES,
  };
}

export function oauthChallenge(origin) {
  // Local HTTP previews still accept legacy keys; never advertise an insecure OAuth issuer.
  if (new URL(origin).protocol !== "https:") return 'Bearer realm="tanmay-mcp"';
  return 'Bearer resource_metadata="' + resourceURL(secureOrigin(origin)) + '?oauth=resource", scope="mcp"';
}

function checkUniqueParameters(params) {
  const seen = new Set();
  for (const name of params.keys()) {
    if (seen.has(name)) throw oauthError("invalid_request");
    seen.add(name);
  }
}

function requestedScope(value) {
  if (value === null) return MCP_SCOPE;
  const values = new Set(value.split(" "));
  if (!values.has(MCP_SCOPE) || [...values].some((scope) => !SCOPES.includes(scope))) {
    throw oauthError("invalid_scope");
  }
  return SCOPES.filter((scope) => values.has(scope)).join(" ");
}

/** Validate every parameter before using the callback, including on denial. */
export function readOAuthAuthorization(input, origin) {
  secureOrigin(origin);
  const url = new URL(input.url || input);
  if (url.origin !== origin || url.href.length > 16_384) throw oauthError("invalid_request");
  const params = url.searchParams;
  checkUniqueParameters(params);
  const clientId = params.get("client_id");
  const redirectUri = params.get("redirect_uri");
  const resource = params.get("resource");
  const challenge = params.get("code_challenge");
  const state = params.get("state");
  if (clientId !== CLIENT || redirectUri !== CALLBACK) throw oauthError("invalid_client");
  if (resource !== resourceURL(origin)) throw oauthError("invalid_target");
  if (params.get("response_type") !== "code") throw oauthError("unsupported_response_type");
  if (params.has("response_mode") && params.get("response_mode") !== "query") throw oauthError("invalid_request");
  if (params.get("code_challenge_method") !== "S256" || !challenge || !TOKEN_PATTERN.test(challenge)) {
    throw oauthError("invalid_request");
  }
  if (state !== null && (state.length > 2048 || /[\r\n]/.test(state))) throw oauthError("invalid_request");
  return { clientId, redirectUri, resource, challenge, state, scope: requestedScope(params.get("scope")) };
}

function callback(origin, intent, key, value) {
  if (intent.redirectUri !== CALLBACK || intent.clientId !== CLIENT || intent.resource !== resourceURL(origin)) {
    throw oauthError("invalid_client");
  }
  const target = new URL(CALLBACK);
  target.searchParams.set(key, value);
  target.searchParams.set("iss", origin);
  if (intent.state !== null) target.searchParams.set("state", intent.state);
  return target.href;
}

export function denyOAuthAuthorization(origin, intent) {
  return callback(origin, intent, "error", "access_denied");
}

// Only this pinned public client document may be fetched. Its live metadata must
// still authorize the pinned callback and public-client PKCE token exchange.
let clientValidUntil = 0;
async function verifyClientDocument() {
  if (Date.now() < clientValidUntil) return;
  let doc;
  try {
    const response = await fetch(CLIENT, {
      headers: { Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw new Error();
    doc = JSON.parse(await boundedRequestText(response, 16_384));
  } catch {
    throw oauthError("temporarily_unavailable", 503);
  }
  const methods = doc?.token_endpoint_auth_methods_supported ?? [doc?.token_endpoint_auth_method];
  if (doc?.client_id !== CLIENT || !Array.isArray(doc.redirect_uris) || !doc.redirect_uris.includes(CALLBACK) ||
      !Array.isArray(methods) || !methods.includes("none") ||
      !Array.isArray(doc.grant_types) || !doc.grant_types.includes("authorization_code") ||
      !doc.grant_types.includes("refresh_token") ||
      !Array.isArray(doc.response_types) || !doc.response_types.includes("code")) {
    throw oauthError("invalid_client");
  }
  clientValidUntil = Date.now() + 5 * MINUTE;
}

const schema = [
  `CREATE TABLE IF NOT EXISTS ai_oauth_grants (
    id TEXT PRIMARY KEY, connection_id TEXT NOT NULL, resource TEXT NOT NULL, scope TEXT NOT NULL,
    challenge TEXT NOT NULL, code_hash TEXT NOT NULL UNIQUE, code_until INTEGER NOT NULL,
    access_hash TEXT UNIQUE, access_until INTEGER, refresh_hash TEXT UNIQUE,
    expires_at INTEGER NOT NULL, revoked_at INTEGER)`,
  "CREATE INDEX IF NOT EXISTS ai_oauth_grant_expiry ON ai_oauth_grants(expires_at)",
  "CREATE TABLE IF NOT EXISTS ai_oauth_spent (hash TEXT PRIMARY KEY, grant_id TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS ai_oauth_spent_grant ON ai_oauth_spent(grant_id)",
  `CREATE TRIGGER IF NOT EXISTS ai_oauth_remember_refresh AFTER UPDATE OF refresh_hash ON ai_oauth_grants
    WHEN OLD.refresh_hash IS NOT NULL AND NEW.refresh_hash IS NOT OLD.refresh_hash
    BEGIN INSERT INTO ai_oauth_spent(hash,grant_id) VALUES(OLD.refresh_hash,OLD.id); END`,
  `CREATE TRIGGER IF NOT EXISTS ai_oauth_forget_refresh AFTER DELETE ON ai_oauth_grants
    BEGIN DELETE FROM ai_oauth_spent WHERE grant_id=OLD.id; END`,
  `CREATE TRIGGER IF NOT EXISTS ai_oauth_revoke_connection AFTER UPDATE OF revoked_at ON ai_oauth_grants
    WHEN OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL
    BEGIN UPDATE ai_connections SET revoked_at=NEW.revoked_at WHERE id=NEW.connection_id AND revoked_at IS NULL; END`,
  `CREATE TRIGGER IF NOT EXISTS ai_oauth_expire_connection AFTER DELETE ON ai_oauth_grants
    BEGIN UPDATE ai_connections SET revoked_at=OLD.expires_at WHERE id=OLD.connection_id AND revoked_at IS NULL; END`,
];
const ready = new WeakMap();
function ensureOAuth(db) {
  if (!ready.has(db)) {
    ready.set(db, db.batch(schema.map((sql) => db.prepare(sql))).catch((error) => {
      ready.delete(db);
      throw error;
    }));
  }
  return ready.get(db);
}

// Only consent creates the first grant. An exchange may arrive before the
// account tables exist, including on installations with only old OAuth tables.
async function existingOAuth(db) {
  if (!ready.has(db)) {
    const count = await db.prepare(`SELECT count(*) AS n FROM sqlite_master WHERE type='table'
      AND name IN ('ai_connections','ai_oauth_grants')`).first("n");
    if (count !== 2) return false;
  }
  await ensureOAuth(db);
  return true;
}

const base64url = (bytes) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const randomToken = (prefix) => prefix + base64url(crypto.getRandomValues(new Uint8Array(32)));
const digest = async (value) => base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
const tokenMatches = (value, prefix) =>
  typeof value === "string" && value.startsWith(prefix) && TOKEN_PATTERN.test(value.slice(prefix.length));
export const isOAuthAccessToken = (value) => tokenMatches(value, "tmoa_");

export async function finishOAuthAuthorization(db, origin, intent, connectionId, connectionStatement) {
  const code = randomToken("tmoc_");
  const redirect = callback(origin, intent, "code", code);
  await verifyClientDocument();
  await ensureOAuth(db);
  const now = Date.now();
  const insert = db.prepare(`INSERT INTO ai_oauth_grants
    (id,connection_id,resource,scope,challenge,code_hash,code_until,expires_at)
    VALUES(?,?,?,?,?,?,?,?)`).bind(crypto.randomUUID(), connectionId, intent.resource,
      intent.scope, intent.challenge, await digest(code), now + 5 * MINUTE, now + 5 * MINUTE);
  // The account adapter can include its connection insert so no unused
  // credential or orphaned grant survives a partial consent operation.
  await db.batch([
    db.prepare("DELETE FROM ai_oauth_grants WHERE id IN (SELECT id FROM ai_oauth_grants WHERE expires_at<=? LIMIT 50)").bind(now),
    ...(connectionStatement ? [connectionStatement] : []),
    insert,
  ]);
  return redirect;
}

const activeConnection = "EXISTS (SELECT 1 FROM ai_connections c WHERE c.id=ai_oauth_grants.connection_id AND c.revoked_at IS NULL)";
export async function oauthConnectionId(db, origin, token) {
  if (!isOAuthAccessToken(token)) return null;
  if (!(await existingOAuth(db))) return null;
  const row = await db.prepare(`SELECT connection_id FROM ai_oauth_grants
    WHERE access_hash=? AND resource=? AND access_until>? AND revoked_at IS NULL AND ${activeConnection}`)
    .bind(await digest(token), resourceURL(origin), Date.now()).first();
  return row?.connection_id || null;
}

function tokenResponse(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: {
    "Cache-Control": "no-store", Pragma: "no-cache", "X-Content-Type-Options": "nosniff", ...headers,
  } });
}

async function exchange(db, origin, params) {
  const grantType = params.get("grant_type");
  const codeGrant = grantType === "authorization_code";
  if (!codeGrant && grantType !== "refresh_token") throw oauthError("unsupported_grant_type");
  if (params.get("client_id") !== CLIENT || params.has("client_secret") || params.has("client_assertion") ||
      params.has("client_assertion_type")) throw oauthError("invalid_client");
  const resource = resourceURL(origin);
  if ((codeGrant || params.has("resource")) && params.get("resource") !== resource) throw oauthError("invalid_target");

  const credential = params.get(codeGrant ? "code" : "refresh_token");
  if (!tokenMatches(credential, codeGrant ? "tmoc_" : "tmor_")) throw oauthError("invalid_grant");
  const credentialHash = await digest(credential);
  const now = Date.now();
  let match, matchBindings;
  if (codeGrant) {
    const verifier = params.get("code_verifier");
    if (!verifier || !VERIFIER_PATTERN.test(verifier) || params.get("redirect_uri") !== CALLBACK) {
      throw oauthError("invalid_grant");
    }
    match = "code_hash=? AND challenge=? AND code_until>? AND access_hash IS NULL";
    matchBindings = [credentialHash, await digest(verifier), now];
  } else {
    match = "refresh_hash=?";
    matchBindings = [credentialHash];
  }
  if (!(await existingOAuth(db))) throw oauthError("invalid_grant");
  const accessToken = randomToken("tmoa_");
  const refreshToken = randomToken("tmor_");
  const scope = params.has("scope") ? requestedScope(params.get("scope")) : null;
  // A single CAS in D1 consumes the old credential and installs both new
  // hashes. Concurrent exchanges cannot both win, even on different Workers.
  const sql = `UPDATE ai_oauth_grants SET access_hash=?,access_until=${codeGrant ? "?" : "MIN(?, expires_at)"},refresh_hash=?${codeGrant ? ",expires_at=?" : ""}
    WHERE ${match} AND resource=? AND expires_at>? AND revoked_at IS NULL AND ${activeConnection}
    ${scope === null ? "" : "AND scope=?"}`;
  const accessHash = await digest(accessToken);
  const update = db.prepare(sql).bind(accessHash, now + ACCESS_SECONDS * 1000, await digest(refreshToken),
    ...(codeGrant ? [now + 90 * DAY] : []), ...matchBindings, resource, now, ...(scope === null ? [] : [scope]));
  const lookup = db.prepare("SELECT scope,access_until FROM ai_oauth_grants WHERE access_hash=? AND revoked_at IS NULL").bind(accessHash);
  const batch = await db.batch([update, lookup]);
  const grant = batch[1].results[0];
  if (!grant) {
    if (codeGrant) {
      // Redemption of the same code with a valid verifier a second time
      // revokes tokens issued for it, as recommended by RFC 6749 §4.1.2.
      await db.prepare(`UPDATE ai_oauth_grants SET revoked_at=? WHERE code_hash=? AND challenge=?
        AND code_until>? AND resource=? AND access_hash IS NOT NULL AND revoked_at IS NULL`)
        .bind(now, ...matchBindings, resource).run();
    } else {
      // Reusing a rotated refresh credential compromises the token family.
      // Only a previously valid secret for this resource can revoke the grant.
      await db.prepare(`UPDATE ai_oauth_grants SET revoked_at=? WHERE id=(SELECT grant_id FROM ai_oauth_spent WHERE hash=?)
        AND resource=? AND revoked_at IS NULL`).bind(now, credentialHash, resource).run();
    }
    throw oauthError("invalid_grant");
  }
  return { access_token: accessToken, token_type: "Bearer", expires_in: Math.ceil((grant.access_until - now) / 1000),
    refresh_token: refreshToken, scope: grant.scope };
}

export async function oauthToken(request, db) {
  if (request.method !== "POST") return tokenResponse({ error: "invalid_request" }, 405, { Allow: "POST" });
  if (request.headers.has("Authorization")) return tokenResponse({ error: "invalid_client" }, 400);
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/x-www-form-urlencoded") {
    return tokenResponse({ error: "invalid_request" }, 400);
  }
  const origin = new URL(request.url).origin;
  try {
    secureOrigin(origin);
    const text = await boundedRequestText(request, 16_384);
    if (text === null) throw oauthError("invalid_request", 413);
    const params = new URLSearchParams(text);
    checkUniqueParameters(params);
    return tokenResponse(await exchange(db, origin, params));
  } catch (error) {
    if (error.status && error.code) return tokenResponse({ error: error.code }, error.status);
    return tokenResponse({ error: "server_error" }, 500);
  }
}
