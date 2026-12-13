import { handleMcp, handleClientAi } from "./mcp/http.js";
import { handleExercisePolicy, handleCustomExercises } from "../src/shared/product/exercisePolicyServer.js";
import { ensureClientIdentities, clientIdentityConflict, registerClientIdentity, clientAccessRevoked, allowJoinAttempt } from "../src/shared/product/clientIdentityServer.js";
import { boundedRequestText } from "../src/shared/product/boundedRequestText.js";
import { handleClientModules, ensureClientModuleCommands, moduleCommandAckStatements } from "../src/shared/product/clientModulesServer.js";
import { verifiedAccessEmail } from "../src/shared/product/accessIdentity.js";
import { moduleCommandRevisions } from "../src/shared/product/clientModules.js";
import { mediaUploadLimit, audioPlaybackMime } from "../src/shared/product/mediaLimits.js";
import { guardedStorage, handleStorageBudget, storageBudgetFailure } from "../src/shared/product/storageBudgetServer.js";
import { handleAccountBackup } from "../src/shared/product/accountBackup.js";
import { handleTrainingFeedback } from "../src/shared/product/trainingFeedbackServer.js";
import { handlePlanAcknowledgements } from "../src/shared/product/planAcknowledgementServer.js";
import { ensureTrainingHistory, prepareTrainingHistory, stageHistoryPage, historyCommit, forgetHistory } from "../src/shared/product/trainingHistoryServer.js";
import { exerciseMotionAsset } from '../src/shared/product/exerciseMotionAsset.js';
import { STATE_LIMIT, ensureStateStorage, encodeState, readStateMeta, readStateDocument, writeStateDocument, stateFailure } from "../src/shared/product/stateStorage.js";
import { handleStateTransport } from "../src/shared/product/stateTransportServer.js";
import { handleContentLibrary } from "./contentLibrary.js";
import { marketFrameResponse } from "../src/shared/product/marketFramePolicy.js";
import { handleTogether } from "../src/shared/product/togetherApi.js";
import { calendarConfigResponse } from "../src/shared/product/calendarPublicConfig.js";
import { handlePersonalCalendar } from "../src/shared/product/personalCalendarServer.js";
import { clientProfile, handleClientProfile, handleLegacyClientName } from "./clientProfile.js";
import { createSourceCatalogueHandler } from "../src/shared/product/sourceCatalogueApi.js";
const handleSourceCatalogue=createSourceCatalogueHandler({fetchImpl:(...args)=>globalThis.fetch(...args)});
import { createSkyTimeZoneHandler } from "../src/shared/product/skyGeocodingApi.js";
const handleSkyTimeZone=createSkyTimeZoneHandler({fetchImpl:(...args)=>globalThis.fetch(...args)});
import { readDelivery, writeDelivery, receiveDelivery } from "../src/training/deliveryStore.js";
// tanmay-klient — Worker (client edition).
//
// Client Operations V1 adds the client half of the booking domain. It reads
// and writes the same tables as the coach application, in this very database,
// and it never takes a client id from a request: the identity comes from the
// Access header and the Worker looks the booking client up itself.
// Same API surface as tanmay-web, with ONE structural change:
// the user id is derived from the Cloudflare Access identity header,
// not a constant. Every client authenticated by Access gets their own
// isolated slice of D1 and R2. Adding client #2 = adding an email to
// the Access policy. Nothing else changes.
//
// Storage layout (identical shape to tanmay-web, keyed per user):
//   D1  state.user_id = <derived id>
//   R2  files/<derived id>/<file id>

import { handleClient } from "./booking/api.js";
// Vědomé sdílení má tvar, ne důvěru. Souhrn se ověřuje i tady, na serveru —
// klient může poslat cokoliv a prohlížeč není hranice. Sdílené jádro drží
// tentýž kontrakt, jaký používá aplikace při skládání souhrnu.
import { validateShareSnapshot } from "../src/shared/product/visibility.js";
import { coachShareSnapshot } from "../src/shared/product/coachShare.js";
import { coachGoalsForClient } from "../src/shared/product/compass.js";
import { CLIENT_OPTIONAL } from "../src/shared/product/roles.js";

// Derive a stable, filesystem-safe user id from the Access email.
// "jan.novak@gmail.com" -> "jan-novak-gmail-com"
function accessEmail(request) {
  return (request.headers.get("cf-access-authenticated-user-email") || "").trim().toLowerCase();
}
function userIdFrom(request) {
  const email = accessEmail(request);
  if (!email) return null;
  const id = email.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return id || null;
}

// SRÁŽKA IDENTIT · očištění adresy není prosté zobrazení. "jan.novak@gmail.com",
// "jan+novak@gmail.com" i "jan_novak@gmail.com" spadnou na totéž id — a u
// plus-adres je druhá schránka opravdu dosažitelná někomu jinému. Kdo přijde
// jako druhý, nesmí dostat prostor prvního. Odvození neměníme (to by osiřela
// data, která už v D1 leží); místo toho hlídáme, že id patří téže adrese.
async function identityConflict(env, userId, email) {
  return clientIdentityConflict(env.DB, userId, email);
}

// OTISK VLASTNÍKA · prohlížeč si potřebuje pamatovat, komu místní úložiště
// patří, aby ho po přihlášení jiného člověka neotevřel. Pro toto porovnání
// používá neobrátitelný otisk; ověřený e-mail se vrací zvlášť jen pro Účet.
const OWNER_SALT = "tanmay-klient/owner/v1";
async function ownerTag(userId) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(OWNER_SALT + ":" + userId));
  return Array.from(new Uint8Array(buf).slice(0, 8)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function unauthorized() {
  return Response.json(
    { ok: false, error: "no authenticated identity (Cloudflare Access header missing)" },
    { status: 401 }
  );
}

function identityConflictResponse() {
  return Response.json(
    { ok: false, error: "identity conflict: this space belongs to a different address" },
    { status: 409 }
  );
}

// ---- D1 state document -----------------------------------------------------
const stateSchemaReady = new WeakMap();
function ensureSchema(env) {
  let work = stateSchemaReady.get(env.DB);
  if (!work) {
    work = initializeSchema(env).catch(error => { stateSchemaReady.delete(env.DB); throw error; });
    stateSchemaReady.set(env.DB, work);
  }
  return work;
}
async function initializeSchema(env) {
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS state (
       user_id    TEXT PRIMARY KEY,
       doc        TEXT NOT NULL,
       updated_at INTEGER NOT NULL,
       version    INTEGER NOT NULL DEFAULT 1
     )`
  ).run();
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS members (
       user_id   TEXT PRIMARY KEY,
       email     TEXT NOT NULL,
       joined_at INTEGER NOT NULL,
       name      TEXT
     )`
  ).run();
  // Plán od Tanyho · píše do ní kokpit přes KLIENT_DB, klient ji jen čte.
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS plans (
       user_id    TEXT PRIMARY KEY,
       doc        TEXT NOT NULL,
       updated_at INTEGER NOT NULL
     )`
  ).run();
  // Cíle a prameny od Tanyho · stejný tvar jako plán. Klient je čte, nepíše.
  // Jeho vlastní postup a soukromé poznámky k nim leží v jeho dokumentu,
  // kam trenér nevidí — sem se nikdy nevracejí.
  for (const jmeno of ["goals", "sources"]) {
    await env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS ` + jmeno + ` (
         user_id    TEXT PRIMARY KEY,
         doc        TEXT NOT NULL,
         updated_at INTEGER NOT NULL
       )`
    ).run();
  }
  // migrace starší tabulky bez sloupce name — bezpečně, jen jednou selže naprázdno
  try { await env.DB.prepare("ALTER TABLE members ADD COLUMN name TEXT").run(); } catch {}
  try { await env.DB.prepare("ALTER TABLE members ADD COLUMN share TEXT").run(); } catch {}
  // Zapnuté soukromé místnosti. Trenér potřebuje vědět, které moduly má klient
  // otevřené, aby uměl poradit — ale jeho dotaz kvůli tomu nesmí sahat do
  // `state.doc`, kde leží Deník a Zápisník. Klient je sem zapisuje sám.
  try { await env.DB.prepare("ALTER TABLE members ADD COLUMN modules TEXT").run(); } catch {}
  await ensureClientIdentities(env.DB);
}

// ---- Plán od Tanyho · jen ke čtení ----------------------------------------
// Klient plán neupravuje. Co s ním udělal, se vrací kanálem share, ne sem.
async function handlePlan(request, env, userId) {
  if (new URL(request.url).pathname.endsWith("/received") && request.method === "POST") {
    let body; try { body=await request.json(); } catch { return Response.json({ok:false,error:"invalid JSON body"},{status:400}); }
    const result=await receiveDelivery(env.DB,userId,body.revision);
    return Response.json(result,{status:result.status});
  }
  if (request.method !== "GET") return Response.json({ok:false,error:"method not allowed"},{status:405});
  return Response.json(await readDelivery(env.DB,userId), { headers: { "Cache-Control": "no-store, private" } });
}

// ---- Cíle a prameny od Tanyho · jen ke čtení ------------------------------
// Klient je needituje. Co si k nim píše sám, zůstává v jeho dokumentu.
async function handleKlientDoc(request, env, userId, jmeno) {
  if (request.method !== "GET") {
    return Response.json({ ok: false, error: "method not allowed" }, { status: 405 });
  }
  await ensureSchema(env);
  const row = await env.DB.prepare("SELECT doc, updated_at FROM " + jmeno + " WHERE user_id = ?").bind(userId).first();
  if (!row) return Response.json({ doc: null, updated_at: null });
  let doc = null;
  try { doc = JSON.parse(row.doc); } catch {}
  // Trenérova poznámka u cíle je jeho pracovní záznam · ke klientovi nejde.
  if (jmeno === "goals" && doc !== null) doc = coachGoalsForClient(doc);
  return Response.json({ doc, updated_at: row.updated_at }, { headers: { "Cache-Control": "no-store, private" } });
}

// ---- Membership: Access pouští dovnitř kohokoli (policy Everyone),
// ---- ale prostor se otevře až vstupním slovem od Tanyho. Jednou provždy.
const normWord = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");

async function isMember(env, userId, email) {
  await ensureSchema(env);
  const row = await env.DB.prepare("SELECT 1 AS ok FROM members m JOIN client_identity_bindings i ON i.user_id=m.user_id WHERE m.user_id=? AND lower(trim(m.email))=? AND i.email=?").bind(userId,email,email).first();
  return !!row;
}

async function handleMe(env, userId, email) {
  await ensureSchema(env);
  const row = await env.DB.prepare("SELECT m.name FROM members m JOIN client_identity_bindings i ON i.user_id=m.user_id WHERE m.user_id=? AND lower(trim(m.email))=? AND i.email=?").bind(userId,email,email).first();
  const personal = row ? await clientProfile(env.DB, userId) : null;
  return Response.json({ member: !!row, name: personal?.profile.name || "", email, owner: await ownerTag(userId) }, { headers: { "Cache-Control": "no-store, private" } });
}

async function handleJoin(request, env, userId) {
  if (request.method !== "POST") {
    return Response.json({ ok: false, error: "method not allowed" }, { status: 405 });
  }
  if (await clientAccessRevoked(env.DB,userId)) return Response.json({ok:false,code:"access-revoked"},{status:403,headers:{"Cache-Control":"no-store"}});
  if (!await allowJoinAttempt(env.DB,userId)) return Response.json({ok:false,code:"invite-rate-limited"},{status:429,headers:{"Retry-After":"900","Cache-Control":"no-store"}});
  const input=await boundedRequestText(request,4096);
  if(input===null)return new Response(null,{status:413});
  let body;
  try { body = JSON.parse(input) || {}; } catch { body = {}; }
  const expected = normWord(env.INVITE_WORD);
  if (!expected) {
    return Response.json({ ok: false, error: "INVITE_WORD is not configured" }, { status: 500 });
  }
  if (normWord(body.word) !== expected) {
    return Response.json({ ok: false, error: "wrong word" }, { status: 403 });
  }
  const email = accessEmail(request);
  // Vstupní slovo nesmí být cesta do cizího prostoru: když id už drží jiná
  // adresa, členství nevzniká.
  if (await identityConflict(env, userId, email)) return identityConflictResponse();
  if (!(await registerClientIdentity(env.DB, userId, email, {files:env.FILES}))) return identityConflictResponse();
  return Response.json({ ok: true });
}

// Documents are stored in atomic UTF-8 chunks; legacy rows remain available for recovery.
async function shareForCoach(db, userId, snapshot) {
  if (snapshot == null) return null;
  const check = validateShareSnapshot(snapshot);
  if (!check.ok) throw Object.assign(new Error("share summary refused"), { code: "share-summary-refused", status: 400 });
  const plan = snapshot.training && await db.prepare("SELECT doc FROM plans WHERE user_id = ?").bind(userId).first();
  const share = coachShareSnapshot(snapshot, plan?.doc ? JSON.parse(plan.doc) : null);
  return share ? JSON.stringify(share) : null;
}
async function transportClientMetadata(body, db, userId) {
  const hasShare = Object.prototype.hasOwnProperty.call(body, "share");
  const shareValue = await shareForCoach(db, userId, body.share);
  const modules = Array.isArray(body.modules) ? [...new Set(body.modules.filter(key => CLIENT_OPTIONAL.includes(key) || key === "memento"))] : null;
  const trainingHistory = await prepareTrainingHistory(db, userId, body.trainingHistory, shareValue);
  return { hasShare, shareValue, trainingHistory, modulesValue: modules ? JSON.stringify(modules) : null, moduleCommands: moduleCommandRevisions(body.moduleCommands) };
}
async function handleState(request, env, userId) {

  try {
    await ensureSchema(env);
    await ensureStateStorage(env.DB);
    await ensureClientModuleCommands(env.DB);
    if (request.method === "PUT") await ensureTrainingHistory(env.DB);
    if (new URL(request.url).searchParams.get("transport") === "chunks") {
      return handleStateTransport(request, {
        db: env.DB, userId, checkRev: false, prepareMetadata: body => transportClientMetadata(body, env.DB, userId),
        // Recheck in-flight uploads created before this release or before a plan was withdrawn.
        historyPage: body => stageHistoryPage(env.DB, userId, body),
        extraStatements: async (metadata, guard, id, token, uploadId) => [
          ...await historyCommit(env.DB, guard, id, token, uploadId, metadata.trainingHistory, metadata.shareValue),
          ...(metadata.hasShare ? [env.DB.prepare("UPDATE members SET share=? WHERE user_id=? AND " + guard).bind(await shareForCoach(env.DB, userId, metadata.shareValue ? JSON.parse(metadata.shareValue) : null), userId, id, token)] : []),
          env.DB.prepare("UPDATE members SET modules=? WHERE user_id=? AND " + guard).bind(metadata.modulesValue, userId, id, token),
          ...moduleCommandAckStatements(env.DB, userId, metadata.moduleCommands, guard, id, token),
        ],
      });
    }
    if (request.method === "GET") {
      if (new URL(request.url).searchParams.get("meta") === "1") {
        return Response.json({ ok: true, meta: true, ...await readStateMeta(env.DB, userId), limit: STATE_LIMIT, safe: STATE_LIMIT });
      }
      return Response.json({ ok: true, ...await readStateDocument(env.DB, userId), limit: STATE_LIMIT, safe: STATE_LIMIT });
    }
    if (request.method !== "PUT") return Response.json({ ok: false, code: "method" }, { status: 405 });
    let body;
    try { body = await request.json(); } catch { return Response.json({ ok: false, code: "bad-json" }, { status: 400 }); }
    const doc = body && "doc" in body ? body.doc : null;
    const encoded = encodeState(doc);
    // Vědomé sdílení: klientská aplikace přibaluje snímek (nebo null = vypnuto).
    // Tvar se ověřuje tady. Když souhrn neprojde, sdílení se zneplatní —
    // radši ať trenér nevidí nic, než aby uviděl něco, co vidět nemá.
    const shareValue = body && "share" in body ? await shareForCoach(env.DB, userId, body.share) : undefined;
    let modulesValue = null;
    // Zapnuté soukromé místnosti do vlastního sloupce. Jen jména z povoleného
    // seznamu — nic jiného se odsud k trenérovi nedostane.
    {
      let mods = null;
      try {
        const doc = body && body.doc;
        const list = doc && doc.coll && doc.coll.modules;
        if (Array.isArray(list)) {
          mods = JSON.stringify(list.filter((k) => CLIENT_OPTIONAL.indexOf(k) !== -1));
        }
        const memento = doc && doc.coll && doc.coll.memento && doc.coll.memento.zapnuto;
        if (memento) {
          const cur = mods ? JSON.parse(mods) : [];
          if (cur.indexOf("memento") === -1) cur.push("memento");
          mods = JSON.stringify(cur);
        }
      } catch { mods = null; }
      modulesValue = mods;
    }

    const receipt = await writeStateDocument(env.DB, userId, encoded, {
      expectedVersion: Number.isInteger(body?.baseVersion) ? body.baseVersion : undefined,
      checkRev: false,
      extraStatements: (guard, id, token) => [
        ...forgetHistory(env.DB, guard, id, token),
        ...(shareValue !== undefined ? [env.DB.prepare("UPDATE members SET share = ? WHERE user_id = ? AND " + guard).bind(shareValue, userId, id, token)] : []),
        env.DB.prepare("UPDATE members SET modules = ? WHERE user_id = ? AND " + guard).bind(modulesValue, userId, id, token),
        ...moduleCommandAckStatements(env.DB, userId, doc?.coll?.moduleCommandRevisions, guard, id, token),
      ],
    });
    return Response.json({ ok: true, ...receipt, limit: STATE_LIMIT, safe: STATE_LIMIT });
  } catch (error) { return stateFailure(error); }
}

// ---- Hlavičky ------------------------------------------------------------
// Doména neposílala žádnou bezpečnostní hlavičku. Tohle je nejpřísnější
// podoba, která tuhle aplikaci nerozbíjí: skripty jen naše, rámování žádné,
// odkazy ven bez adresy stránky. Styly zůstávají povolené vloženě — celá
// aplikace je psaná inline styly a hodnotami motivu, takže „unsafe-inline"
// v style-src tu není nedbalost, ale popis skutečnosti.
// Vložený skript v index.html (dorovnání barvy pole ještě před vykreslením)
// je povolený otiskem, ne plošným 'unsafe-inline' — a test hlídá, že otisk
// pořád sedí. Styly vložené zůstávají: aplikace je psaná inline styly a
// hodnotami motivu, tvrdit u nich přísnost by bylo nepřesné.
const INDEX_INLINE_SCRIPT_HASH = "sha256-0uKUTwJKRVpDAD+kmnhUafn0eM1tad+vcflP6ahD0/0=";
const CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-src 'self' https://accounts.google.com",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self' '" + INDEX_INLINE_SCRIPT_HASH + "' https://accounts.google.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https://covers.openlibrary.org https://m.media-amazon.com https://tanmaypractice.com/apple-touch-icon.png https://tanmaypractice.com/icon-192.png https://tanmaypractice.com/icon-512.png https://tanmaypractice.com/icon-maskable-512.png",
  "media-src 'self' data: blob:",
  "connect-src 'self' https://openlibrary.org https://v3-cinemeta.strem.io https://itunes.apple.com https://www.googleapis.com https://accounts.google.com https://photon.komoot.io",
  "worker-src 'self'",
  "manifest-src 'self'",
].join("; ");

function withSecurityHeaders(res) {
  const h = new Headers(res.headers);
  h.set("Content-Security-Policy", CSP);
  h.set("X-Content-Type-Options", "nosniff");
  h.set("Referrer-Policy", "no-referrer");
  h.set("X-Frame-Options", "DENY");
  h.set("Permissions-Policy", "geolocation=(), camera=(), payment=(), usb=(), interest-cohort=()");
  h.set("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  h.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

// ---- R2 files ---------------------------------------------------------------
const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

function decodePathId(value) {
  try { return decodeURIComponent(value); } catch { return ""; }
}

// Typ obsahu si u nahrávání určuje ten, kdo nahrává. Kdyby se takový soubor
// podal zpět jako text/html, běžel by cizí kód na naší doméně a viděl by na
// všechno, co tu člověk má. Vlastní médium podáváme, jak přišlo; cokoli
// jiného odchází jako stažení a nikdy se nevykresluje.
const INLINE_OK = /^(image\/|audio\/|video\/|application\/pdf$|text\/plain)/i;
// SVG a text jsou obrázek i dokument zároveň — pískoviště je odřízne od
// naší domény, aniž by přestaly být obrázkem v <img>.
const NEEDS_SANDBOX = /^(image\/svg|text\/)/i;

function fileKey(userId, id) {
  return `files/${userId}/${id}`;
}

async function handleFiles(request, env, userId, id) {
  if (!ID_RE.test(id)) {
    return Response.json({ ok: false, error: "invalid file id" }, { status: 400 });
  }
  const key = fileKey(userId, id);

  if (request.method === "PUT") {
    if (!request.body) {
      return Response.json({ ok: false, error: "empty body" }, { status: 400 });
    }
    const fileLimit = mediaUploadLimit(request.headers.get("Content-Type"), request.headers.get("X-File-Name"));
    // R2 requires a known-length stream. Blob/File uploads provide this header
    // through the browser. Keep the original body stream: a TransformStream
    // would lose its known length, and buffering 95 MiB risks Worker memory.
    const lengthHeader = request.headers.get("Content-Length");
    if (lengthHeader === null) {
      return Response.json({ ok: false, code: "media-length-required", error: "content length required", limit: fileLimit }, { status: 411 });
    }
    const length = Number(lengthHeader);
    if (!/^\d+$/.test(lengthHeader) || !Number.isSafeInteger(length) || length < 1) {
      return Response.json({ ok: false, code: "media-size-invalid", error: "invalid content length", limit: fileLimit }, { status: 400 });
    }
    if (length > fileLimit) {
      return Response.json({ ok: false, code: "media-too-large", error: "file too large", limit: fileLimit }, { status: 413 });
    }
    const contentType = request.headers.get("Content-Type") || "application/octet-stream";
    const name = request.headers.get("X-File-Name") || "";
    await env.FILES.put(key, request.body, {
      httpMetadata: { contentType },
      customMetadata: name ? { name } : undefined,
    });
    return Response.json({ ok: true, id });
  }

  if (request.method === "GET") {
    const object = await env.FILES.get(key);
    if (!object) return new Response("Not found", { status: 404 });
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    const ct = audioPlaybackMime(headers.get("Content-Type") || "application/octet-stream", object.customMetadata?.name || "");
    headers.set("Content-Type", ct);
    if (!INLINE_OK.test(ct)) {
      headers.set("Content-Type", "application/octet-stream");
      headers.set("Content-Disposition", "attachment");
    }
    if (!INLINE_OK.test(ct) || NEEDS_SANDBOX.test(ct)) {
      headers.set("Content-Security-Policy", "default-src 'none'; sandbox");
    }
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("ETag", object.httpEtag);
    headers.set("X-Tanmay-File", id);
    if (Number.isFinite(object.size)) headers.set("Content-Length", String(object.size));
    headers.set("Cache-Control", "private, no-store");
    return new Response(object.body, { headers });
  }

  if (request.method === "DELETE") {
    await env.FILES.delete(key);
    return Response.json({ ok: true });
  }

  return Response.json({ ok: false, error: "method not allowed" }, { status: 405 });
}

async function handleFilesList(request, env, userId) {
  if (request.method !== "GET") {
    return Response.json({ ok: false, error: "method not allowed" }, { status: 405 });
  }
  const prefix = `files/${userId}/`;
  const files = [];
  let cursor = undefined;
  do {
    const res = await env.FILES.list({ prefix, cursor, limit: 1000, include: ["httpMetadata", "customMetadata"] });
    for (const o of res.objects) { let name = o.customMetadata?.name || ""; try { name = decodeURIComponent(name); } catch {} files.push({ id: o.key.slice(prefix.length), size: o.size, name, type: o.httpMetadata?.contentType, uploaded: o.uploaded ? new Date(o.uploaded).getTime() : 0 }); }
    cursor = res.truncated ? res.cursor : undefined;
  } while (cursor);
  return Response.json({ files });
}

const worker = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/mcp") return handleMcp(request, env);
    if (url.pathname.startsWith("/api/")) {
      const identity = await verifiedAccessEmail(request,env);
      if (identity.error) return identity.error;
    }
    env = { ...env, FILES: guardedStorage({ db: env.DB, raw: env.FILES, bucket: "client", request, actor: "client:" + (userIdFrom(request) || "guest") }) };

    if (url.pathname === "/api/health") {
      if (!userIdFrom(request)) return unauthorized();
      const result = { db: "unknown", files: "unknown", identity: "unknown" };
      try {
        const row = await env.DB.prepare("SELECT 1 AS ok").first();
        result.db = row && row.ok === 1 ? "ok" : "unexpected";
      } catch {
        result.db = "error";
      }
      try {
        await env.FILES.head("__healthcheck__");
        result.files = "ok";
      } catch {
        result.files = "error";
      }
      result.identity = userIdFrom(request) || "missing";
      // Stav schématu · po nasazení se dá ověřit z aplikace, ne ručním SQL.
      // `ensureSchema` je idempotentní: druhý běh nic nezmění a nic nesmaže.
      // Tady se jen podíváme, co v databázi opravdu stojí.
      //
      // Nutné je právě to, co `ensureSchema` zakládá. Rezervace mají vlastní
      // migraci (`ensureBookingSchema`), která běží až na první rezervační
      // dotaz — dokud si klient nic nedomluvil, její tabulky tu být nemusí
      // a jejich nepřítomnost není nedostatek.
      try {
        await ensureSchema(env);
        const nutne = ["state", "members", "plans", "goals", "sources"];
        const res = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
        const jsou = new Set(((res && res.results) || []).map((r) => r.name));
        const sloupce = await env.DB.prepare("PRAGMA table_info(members)").all();
        const clenSloupce = ((sloupce && sloupce.results) || []).map((r) => r.name);
        result.schema = {
          tables: nutne.filter((n) => jsou.has(n)),
          missing: nutne.filter((n) => !jsou.has(n)),
          memberColumns: clenSloupce,
          ready: nutne.every((n) => jsou.has(n)) && ["name", "share", "modules"].every((c) => clenSloupce.indexOf(c) !== -1),
        };
      } catch {
        result.schema = { error: "unavailable" };
      }
      return Response.json(result, { headers: { "Cache-Control": "no-store" } });
    }

    // Everything under /api/* is per-user; without an Access identity there is no user.
    if (url.pathname.startsWith("/api/")) {
      const userId = userIdFrom(request);
      if (!userId) return unauthorized();

      // Než cokoli jiného: sedí id na tuhle adresu?
      await ensureSchema(env);
      if (await identityConflict(env, userId, accessEmail(request))) return identityConflictResponse();
      // A suspended browser may still hold the previous account's draft.
      // This optional guard binds new clients' requests to their mounted owner
      // without changing Access authentication or breaking older clients.
      const expectedOwner = request.headers.get("X-Tanmay-Owner");
      if (expectedOwner && expectedOwner !== await ownerTag(userId)) {
        return Response.json({ ok: false, code: "account-changed" }, { status: 409 });
      }

      if (url.pathname === "/api/me") {
        return handleMe(env, userId, accessEmail(request));
      }
      if (url.pathname === "/api/join") {
        return handleJoin(request, env, userId);
      }

      // Všechno ostatní je jen pro členy — cizí příchozí nemůže zapisovat
      // do D1 ani plnit R2, dokud nezadá vstupní slovo.
      if (!(await isMember(env, userId, accessEmail(request)))) {
        return Response.json({ ok: false, error: "not a member" }, { status: 403 });
      }
      if (url.pathname.startsWith("/api/ai/")) {
        if (await clientAccessRevoked(env.DB, userId)) return Response.json({ok:false,code:"access-revoked"}, { status:403 });
        return handleClientAi(request, env, userId, url);
      }
      if (url.pathname.startsWith("/api/aspect-boards/")) {
        return env.ASPECT_BOARDS.read(url.pathname, request.method);
      }
      if(url.pathname==="/api/exercise-policy")return handleExercisePolicy(request,{db:env.DB,userId});
      if(url.pathname==="/api/custom-exercises")return handleCustomExercises(request,{db:env.DB,userId});
      if(url.pathname.startsWith("/api/custom-exercises/"))return handleCustomExercises(request,{db:env.DB,userId,id:decodePathId(url.pathname.slice("/api/custom-exercises/".length))});
      if (url.pathname === "/api/modules") return handleClientModules(request, { db: env.DB, userId });
      if (url.pathname === "/api/storage") return handleStorageBudget(request,{db:env.DB,files:env.FILES,role:"client",userId});
      if (url.pathname === "/api/backup") return handleAccountBackup(request, {db:env.DB,actor:`client:${userId}`,userId,role:"client"});
      if (url.pathname === "/api/calendar/config") return calendarConfigResponse(request,env);
      if (url.pathname.startsWith("/api/calendar/")) return handlePersonalCalendar(request,env.DB,`client:${userId}`,env);
      if (url.pathname === "/api/content-library") return handleContentLibrary(request, env);
      if (url.pathname === "/api/source-catalogue") return handleSourceCatalogue(request,{rateKey:userId});
      if (url.pathname === "/api/sky/timezone") return handleSkyTimeZone(request,{rateKey:userId});
      if (url.pathname === "/api/personal-profile") return handleClientProfile(request, env.DB, userId);
      if (url.pathname === "/api/together" || url.pathname.startsWith("/api/together/")) return handleTogether(request, env.DB, `client:${userId}`, { owner: true });

      // Jméno člena — zobrazí se jemu i Tanymu v přehledu klientů.
      if (url.pathname === "/api/profile") {
        return handleLegacyClientName(request, env.DB, userId);
      }

      // Termíny · rezervace, sloty a kredity. Vlastnictví se odvozuje ze
      // session, ne z těla požadavku — cizí id se sem nedá poslat.
      if (url.pathname.startsWith("/api/client/booking") || url.pathname.startsWith("/api/client/bookings")
          || url.pathname === "/api/client/credits") {
        const odpoved = await handleClient(request, env, url, userId, ctx);
        if (odpoved) return odpoved;
        return Response.json({ ok: false, error: "not found" }, { status: 404 });
      }

      if (url.pathname === "/api/state") {
        return handleState(request, env, userId);
      }
      if (url.pathname === "/api/goals") {
        return withSecurityHeaders(await handleKlientDoc(request, env, userId, "goals"));
      }
      if (url.pathname === "/api/sources") {
        return withSecurityHeaders(await handleKlientDoc(request, env, userId, "sources"));
      }
      if (url.pathname === "/api/training-feedback") {
        return handleTrainingFeedback(request, { db: env.DB, userId, coach: false });
      }
      if (url.pathname === "/api/plan/acknowledgements") {
        if (request.method === "PUT" && !expectedOwner) {
          return Response.json({ ok: false, code: "account-changed" }, { status: 409, headers: { "Cache-Control": "no-store" } });
        }
        return handlePlanAcknowledgements(request, { db: env.DB, userId });
      }
      if (url.pathname === "/api/plan" || url.pathname === "/api/plan/received") {
        return handlePlan(request, env, userId);
      }
      if (url.pathname === "/api/files") {
        return handleFilesList(request, env, userId);
      }
      if (url.pathname.startsWith("/api/files/")) {
        const id = decodePathId(url.pathname.slice("/api/files/".length));
        return handleFiles(request, env, userId, id);
      }
      return Response.json({ ok: false, error: "not found" }, { status: 404 });
    }

    if (url.pathname === "/market-chart.html" || url.pathname === "/market-chart") return marketFrameResponse(withSecurityHeaders(await env.ASSETS.fetch(request)));
    const motion = await exerciseMotionAsset(request, env.ASSETS);
    if (motion) return withSecurityHeaders(motion);
    return withSecurityHeaders(await env.ASSETS.fetch(request));
  },
};

export default { ...worker, async fetch(request, env, ctx) {
  try { return await worker.fetch(request, env, ctx); }
  catch (error) { return storageBudgetFailure(error); }
} };
