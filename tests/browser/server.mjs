// Statický server + napodobenina klientského API. Bez závislostí.
// Slouží prohlížečovým zkouškám v tests/browser/ a dá se spustit i ručně:
//   node tests/browser/server.mjs dist 8791
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { join, extname } from "node:path";
import { createBookingFixture } from "./booking-fixture.mjs";
import { makeD1 } from "../helpers/env.js";
import { STATE_LIMIT, ensureStateStorage, encodeState, readStateMeta, readStateDocument, writeStateDocument, stateFailure } from "../../src/shared/product/stateStorage.js";
import { handleStateTransport } from "../../src/shared/product/stateTransportServer.js";
import { validateShareSnapshot } from "../../src/shared/product/visibility.js";
import { coachShareSnapshot } from "../../src/shared/product/coachShare.js";

const ROOT = process.argv[2] || "dist";
const PORT = Number(process.argv[3] || 8791);
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml",
  ".webp": "image/webp", ".ico": "image/x-icon", ".jpg": "image/jpeg" };

/* STAV NA SERVERU · skutečné úložiště, ne napodobenina.
   Aplikace dokument posílá a čte po částech (stateTransportClient). Dřívější
   napodobenina znala jen celý dokument v jednom JSON: zápis skončil chybou,
   stav se nikdy nepotvrdil a cíle, plán ani sdílení se k aplikaci nedostaly —
   na tom padala většina sad. Tady běží týž kód jako ve Workeru nad SQL v paměti.
   Sady stav mažou přiřazením `state.doc = null`; to znamená novou databázi. */
const UCET = "klient";
// Otisk vlastníka, pod kterým napodobenina vystupuje. Sady ho sejí do úložiště
// spolu se zkušebními daty: bez něj je aplikace odloží stranou jako cizí
// (bindClientWorkspaceOwner) a zkouška běží nad prázdným prostorem s uvítáním.
export const ZKUSEBNI_VLASTNIK = "aaaaaaaaaaaaaaaa";
// základní tabulka stavu a řádek člena · ve Workeru je zakládá ensureSchema
function novaDatabaze() {
  const nova = makeD1();
  nova._raw.exec("CREATE TABLE IF NOT EXISTS state (user_id TEXT PRIMARY KEY, doc TEXT NOT NULL, updated_at INTEGER NOT NULL, version INTEGER NOT NULL DEFAULT 1)");
  nova._raw.exec("CREATE TABLE IF NOT EXISTS sada_clen (user_id TEXT PRIMARY KEY, share TEXT)");
  nova._raw.prepare("INSERT INTO sada_clen(user_id, share) VALUES(?, NULL)").run(UCET);
  return nova;
}
let db = novaDatabaze();
export const state = {
  me: { member: true, name: "Test", owner: ZKUSEBNI_VLASTNIK }, files: new Map(), plan: null, goals: null, sources: null, force: { kod: "", metoda: "" },
  set doc(value) { if (value == null) db = novaDatabaze(); else throw new Error("state.doc jde jen vynulovat"); },
  get doc() { return undefined; },
  set version(_value) { /* verzi vede úložiště */ },
  get version() { return 0; },
};
// Souhrn pro trenéra prochází týmiž pravidly jako ve Workeru (shareForCoach).
function souhrnProTrenera(snapshot) {
  if (snapshot == null) return null;
  if (!validateShareSnapshot(snapshot).ok) throw Object.assign(new Error("share summary refused"), { code: "share-summary-refused", status: 400 });
  const share = coachShareSnapshot(snapshot, state.plan || null);
  return share ? JSON.stringify(share) : null;
}
async function ulozenySouhrn() {
  const row = await db.prepare("SELECT share FROM sada_clen WHERE user_id = ?").bind(UCET).first();
  try { return row && row.share ? JSON.parse(row.share) : null; } catch { return null; }
}
// zrcadlí handleState ve worker/index.js
async function stateResponse(request) {
  try {
    await ensureStateStorage(db);
    const url = new URL(request.url);
    if (url.searchParams.get("transport") === "chunks") {
      return await handleStateTransport(request, {
        db, userId: UCET, checkRev: false,
        prepareMetadata: (body) => ({ hasShare: Object.prototype.hasOwnProperty.call(body, "share"), shareValue: souhrnProTrenera(body.share) }),
        extraStatements: (metadata, guard, id, token) => (metadata.hasShare
          ? [db.prepare("UPDATE sada_clen SET share = ? WHERE user_id = ? AND " + guard).bind(souhrnProTrenera(metadata.shareValue ? JSON.parse(metadata.shareValue) : null), UCET, id, token)]
          : []),
      });
    }
    if (request.method === "GET") {
      if (url.searchParams.get("meta") === "1") return Response.json({ ok: true, meta: true, ...await readStateMeta(db, UCET), limit: STATE_LIMIT, safe: STATE_LIMIT });
      return Response.json({ ok: true, ...await readStateDocument(db, UCET), limit: STATE_LIMIT, safe: STATE_LIMIT });
    }
    if (request.method !== "PUT") return Response.json({ ok: false, code: "method" }, { status: 405 });
    let body;
    try { body = await request.json(); } catch { return Response.json({ ok: false, code: "bad-json" }, { status: 400 }); }
    const doc = body && "doc" in body ? body.doc : null;
    const shareValue = body && "share" in body ? souhrnProTrenera(body.share) : undefined;
    const receipt = await writeStateDocument(db, UCET, encodeState(doc), {
      expectedVersion: Number.isInteger(body?.baseVersion) ? body.baseVersion : undefined,
      checkRev: false,
      extraStatements: (guard, id, token) => (shareValue !== undefined
        ? [db.prepare("UPDATE sada_clen SET share = ? WHERE user_id = ? AND " + guard).bind(shareValue, UCET, id, token)]
        : []),
    });
    return Response.json({ ok: true, ...receipt, limit: STATE_LIMIT, safe: STATE_LIMIT });
  } catch (error) { return stateFailure(error); }
}

export function createServer({ bookingFactory = createBookingFixture, accountFixture } = {}) {
  const bookingFixtures = new Map();
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, "http://x");
    const send = (code, body, type) => { res.writeHead(code, { "Content-Type": type || "application/json" }); res.end(body); };
    if (accountFixture) {
      const response = await accountFixture.handle(u, req);
      if (response) return send(response.status, await response.text(), response.headers.get('content-type'));
    }
    // řídicí cesty jen pro zkoušku — v nasazení neexistují
    if (u.pathname === "/__owner") { state.me = { ...state.me, owner: u.searchParams.get("tag") || "" }; state.doc = null; state.version = 0; return send(200, JSON.stringify(state.me)); }
    // VYNUCENÉ SELHÁNÍ · aby šlo v prohlížeči vyzkoušet, co aplikace udělá,
    // když relace vyprší nebo dokument přeroste úložiště. Bez toho se dá
    // napodobit jen výpadek sítě, a právě ten aplikace uměla odjakživa.
    //   /__force?v=302|401|413|html|""  &m=PUT|GET|"" (prázdné = obě)
    if (u.pathname === "/__force") {
      state.force = { kod: u.searchParams.get("v") || "", metoda: (u.searchParams.get("m") || "").toUpperCase() };
      return send(200, JSON.stringify({ ok: true, force: state.force }));
    }
    if (u.pathname === "/__peek") { await ensureStateStorage(db); const now = await readStateDocument(db, UCET); return send(200, JSON.stringify({ doc: now.doc ?? null, version: now.version || 0 })); }
    if (u.pathname === "/api/me") return send(200, JSON.stringify(state.me));
    if (u.pathname === "/api/state" && state.force.kod && (!state.force.metoda || state.force.metoda === req.method)) {
      const f = state.force.kod;
      if (f === "net") { res.socket.destroy(); return; }   // výpadek jen na /api/state
      if (f === "302") { res.writeHead(302, { Location: "https://prihlaseni.example.invalid/cdn-cgi/access/login" }); return res.end(); }
      if (f === "401") return send(401, JSON.stringify({ ok: false, error: "no authenticated identity" }));
      if (f === "413") return send(413, JSON.stringify({ ok: false, code: "too-large", bytes: 2100000, limit: 2000000, safe: 1900000 }));
      if (f === "500") return send(500, JSON.stringify({ ok: false, code: "db", error: "D1_ERROR" }));
      if (f === "html") return send(200, "<!doctype html><html><body>prihlaseni</body></html>", "text/html; charset=utf-8");
    }
    if (u.pathname === "/api/state") {
      const casti = []; for await (const c of req) casti.push(c);
      const hlavicky = new Headers(); for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string" && !["host", "connection", "content-length"].includes(k)) hlavicky.set(k, v);
      const telo = casti.length && !["GET", "HEAD"].includes(req.method) ? Buffer.concat(casti) : undefined;
      const odpoved = await stateResponse(new Request("http://localhost" + req.url, { method: req.method, headers: hlavicky, ...(telo ? { body: telo } : {}) }));
      const ven = {}; odpoved.headers.forEach((v, k) => { if (k !== "content-encoding" && k !== "content-length") ven[k] = v; });
      res.writeHead(odpoved.status, ven);
      return res.end(Buffer.from(await odpoved.arrayBuffer()));
    }
    if (u.pathname === "/__share") return send(200, JSON.stringify({ share: await ulozenySouhrn() }));
    if (u.pathname === "/__plan") { let b = ""; for await (const c of req) b += c; try { state.plan = JSON.parse(b); } catch (e) {} return send(200, JSON.stringify({ ok: true })); }
    if (u.pathname === "/api/plan") return send(200, JSON.stringify({ doc: state.plan || null, updated_at: state.plan ? Date.now() : null }));
    // ---- cíle a prameny od Tanmaye · jen ke čtení ------------------------
    if (u.pathname === "/__goals") { let b = ""; for await (const c of req) b += c; try { state.goals = JSON.parse(b); } catch (e) {} return send(200, JSON.stringify({ ok: true })); }
    if (u.pathname === "/__sources") { let b = ""; for await (const c of req) b += c; try { state.sources = JSON.parse(b); } catch (e) {} return send(200, JSON.stringify({ ok: true })); }
    if (u.pathname === "/api/goals") {
      if (req.method !== "GET") return send(405, JSON.stringify({ error: "method not allowed" }));
      return send(200, JSON.stringify({ doc: state.goals || null, updated_at: state.goals ? Date.now() : null }));
    }
    if (u.pathname === "/api/sources") {
      if (req.method !== "GET") return send(405, JSON.stringify({ error: "method not allowed" }));
      return send(200, JSON.stringify({ doc: state.sources || null, updated_at: state.sources ? Date.now() : null }));
    }
    if (u.pathname === "/api/files") return send(200, JSON.stringify({ files: [] }));
    if (u.pathname.startsWith("/api/files/")) {
      const id = decodeURIComponent(u.pathname.slice("/api/files/".length));
      if (req.method === "PUT") { const ch = []; for await (const c of req) ch.push(c); state.files.set(id, { b: Buffer.concat(ch), t: req.headers["content-type"] }); return send(200, JSON.stringify({ ok: true, id })); }
      if (req.method === "DELETE") { state.files.delete(id); return send(200, JSON.stringify({ ok: true })); }
      const f = state.files.get(id);
      if (!f) return send(404, "Not found", "text/plain");
      res.writeHead(200, { "Content-Type": f.t || "application/octet-stream", "X-Content-Type-Options": "nosniff" });
      return res.end(f.b);
    }
    // Stateful, isolated real Worker: create/move/cancel and credit history
    // survive navigation and reload instead of returning a misleading success.
    // Stateful, isolated real Worker: create/move/cancel and credit history
    // survive navigation and reload instead of returning a misleading success.
    if (u.pathname.startsWith("/api/client/")) {
      try {
        const owner = state.me.owner || "preview";
        const expectedOwner = req.headers["x-tanmay-owner"];
        if (expectedOwner && expectedOwner !== owner) return send(409, JSON.stringify({ ok: false, code: "account-changed" }));
        if (!bookingFixtures.has(owner)) bookingFixtures.set(owner, Promise.resolve(bookingFactory(owner)));
        const fixture = await bookingFixtures.get(owner);
        let body = ""; for await (const chunk of req) body += chunk;
        const result = await fixture.fetch(u.pathname + u.search, {
          // The outer browser fixture uses a readable synthetic owner tag.
          // Bind the validated tag to this isolated Worker's actual identity.
          method: req.method, headers: { ...req.headers, "x-tanmay-owner": fixture.owner }, ...(body ? { body } : {}),
        });
        res.writeHead(result.status, Object.fromEntries(result.headers));
        return res.end(Buffer.from(await result.arrayBuffer()));
      } catch (error) {
        console.error("Local booking fixture failed", error);
        return send(500, JSON.stringify({ ok: false, error: "PREVIEW_BOOKING_ERROR" }));
      }
    }
    if (u.pathname === "/api/files") return send(200, JSON.stringify({ files: [] }));
    if (u.pathname.startsWith("/api/files/")) {
      const id = decodeURIComponent(u.pathname.slice("/api/files/".length));
      if (req.method === "PUT") { const ch = []; for await (const c of req) ch.push(c); state.files.set(id, { b: Buffer.concat(ch), t: req.headers["content-type"] }); return send(200, JSON.stringify({ ok: true, id })); }
      if (req.method === "DELETE") { state.files.delete(id); return send(200, JSON.stringify({ ok: true })); }
      const f = state.files.get(id);
      if (!f) return send(404, "Not found", "text/plain");
      res.writeHead(200, { "Content-Type": f.t || "application/octet-stream", "X-Content-Type-Options": "nosniff" });
      return res.end(f.b);
    }
    if (u.pathname.startsWith("/api/")) return send(404, JSON.stringify({ ok: false, error: "not found" }));
    let p = join(ROOT, u.pathname === "/" ? "index.html" : u.pathname.slice(1));
    try { const s = await stat(p); if (s.isDirectory()) p = join(p, "index.html"); } catch { p = join(ROOT, "index.html"); }
    try {
      const buf = await readFile(p);
      const h = { "Content-Type": MIME[extname(p)] || "application/octet-stream" };
      if (process.env.SMOKE_CSP) { h["Content-Security-Policy"] = process.env.SMOKE_CSP; h["X-Content-Type-Options"] = "nosniff"; }
      res.writeHead(200, h); res.end(buf);
    } catch { send(404, "no", "text/plain"); }
  });
  server.on("close", () => { for (const fixture of bookingFixtures.values()) fixture.then(value => value.close(), () => {}); });
  if (accountFixture) server.on("close", () => accountFixture.close());
  return server;
}

if (process.argv[1] && process.argv[1].endsWith("server.mjs")) createServer().listen(PORT, () => console.log("listening " + PORT));
