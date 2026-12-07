import { denyOAuthAuthorization, finishOAuthAuthorization, readOAuthAuthorization } from "./oauth.js";
import { boundedRequestText } from "../../src/shared/product/boundedRequestText.js";

const COOKIE = "__Host-tanmay-chatgpt-consent";
const TTL = 600_000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const escape = (text) => String(text).replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[c]);
const headers = {
  "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://chatgpt.com/connector_platform_oauth_redirect",
};
const page = (content, status = 200, extra = {}) => new Response(`<!doctype html>
<html lang="cs"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Připojení ChatGPT · Tanmay Practice</title><style>
:root{color-scheme:dark;font:16px/1.5 system-ui,sans-serif;background:#191c19;color:#f4f3eb}
*{box-sizing:border-box}main{max-width:38rem;margin:auto;padding:2rem 1rem 3rem}
h1{font-size:clamp(1.7rem,5vw,2.2rem);line-height:1.15}p{color:#d1d6ca}
fieldset{border:0;padding:0;margin:1.4rem 0}legend{font-weight:650;margin-bottom:.6rem}
label{display:flex;align-items:center;justify-content:space-between;gap:.8rem;flex-wrap:wrap;border-top:1px solid #474d43;padding:.65rem 0}
select,button{font:inherit;border:1px solid #697363;border-radius:.5rem;padding:.55rem .72rem;background:#272d27;color:inherit;min-height:44px}
button{cursor:pointer;margin:.35rem .3rem .35rem 0}button[value=allow]{background:#d7e9bc;color:#192419;border-color:transparent;font-weight:650}
a{color:#d7e9bc}select:focus-visible,button:focus-visible,a:focus-visible{outline:2px solid #daeca7;outline-offset:3px}
</style><main><h1>Připojení ChatGPT k Tanmay Practice</h1>${content}</main></html>`, {
    // A native form with no-referrer may send Origin: null; send the origin without its query.
    status, headers: { ...headers, "Referrer-Policy": "strict-origin", "Content-Type": "text/html; charset=utf-8", ...extra },
  });

function sessionSecret(request) {
  const value = (request.headers.get("Cookie") || "").split(";").map((pair) => pair.trim())
    .find((pair) => pair.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1);
  return uuid.test(value || "") ? value : null;
}

// Bind the form to this browser, identity, exact authorization request and expiry.
async function signature(secret, userId, requestUrl, id, expiry) {
  const utf8 = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", utf8.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = await crypto.subtle.sign("HMAC", key, utf8.encode(JSON.stringify([userId, requestUrl, id, expiry])));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

function formPage(account, rooms, csrf, cookie, message = "") {
  const choices = rooms.map(({ name, label }) => `<label><span>${escape(label)}</span><select name="room_${escape(name)}">
<option value="none">Bez přístupu</option><option value="read">Pouze čtení</option><option value="write">Číst i psát</option></select></label>`).join("");
  return page(`${account ? `<p>Přihlášený účet <strong>${escape(account)}</strong></p>` : ""}
<p>ChatGPT od OpenAI žádá o přístup. Vyber, které místnosti mu zpřístupníš. U každé můžeš zvlášť povolit čtení nebo také zápis.</p>
<form method="post"><input type="hidden" name="csrf" value="${escape(csrf)}">
<fieldset><legend>Místnosti dostupné pro ChatGPT</legend>${choices || "<p>Momentálně nejsou žádné místnosti dostupné pro AI. Jejich dostupnost najdeš v Nastavení → Připojení AI.</p>"}</fieldset>
${message ? `<p role="alert">${escape(message)}</p>` : ""}
<p>Přístup můžeš kdykoli upravit nebo odvolat v Nastavení → Připojení AI.</p>
${rooms.length ? '<button type="submit" name="decision" value="allow">Povolit vybraný přístup</button>' : ""}
<button type="submit" name="decision" value="deny">Zamítnout</button></form>`, message ? 400 : 200,
  { "Set-Cookie": `${COOKIE}=${cookie}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${TTL / 1000}` });
}

export async function handleOAuthConsent(request, db, { userId, accountLabel, rooms, connectionStatement }) {
  const url = new URL(request.url);
  let intent;
  try { intent = readOAuthAuthorization(url, url.origin); }
  catch { return page("<p>Požadavek na připojení je neplatný. Začni znovu v nastavení pluginu v ChatGPT.</p>", 400); }
  if (request.method === "GET") {
    const secret = sessionSecret(request) || crypto.randomUUID();
    const id = crypto.randomUUID(), expiry = String(Date.now() + TTL);
    const proof = await signature(secret, userId, url.href, id, expiry);
    return formPage(accountLabel, rooms, `${id}.${expiry}.${proof}`, secret);
  }
  if (request.method !== "POST") return page("<p>Tato stránka podporuje otevření a odeslání formuláře.</p>", 405, { Allow: "GET, POST" });
  if (request.headers.get("Origin") !== url.origin) return page("<p>Souhlas musíš potvrdit přímo v Tanmay Practice.</p>", 403);
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/x-www-form-urlencoded") {
    return page("<p>Neplatný formát potvrzení.</p>", 415);
  }
  const text = await boundedRequestText(request, 8192);
  if (text === null) return page("<p>Příliš velký formulář.</p>", 413);
  const form = new URLSearchParams(text), csrf = form.get("csrf") || "", secret = sessionSecret(request);
  const [id, expiry, proof] = csrf.split(".");
  if (!secret || !uuid.test(id) || !/^\d{13}$/.test(expiry) || Number(expiry) <= Date.now() ||
      csrf.split(".").length !== 3 || proof !== await signature(secret, userId, url.href, id, expiry)) {
    return page("<p>Platnost potvrzení vypršela. Otevři připojení znovu v ChatGPT.</p>", 403);
  }
  const decision = form.get("decision");
  const redirect = (location) => new Response(null, { status: 303, headers: { ...headers, Location: location } });
  if (decision === "deny") return redirect(denyOAuthAuthorization(url.origin, intent));
  if (decision !== "allow") return page("<p>Potvrď, zda chceš udělit přístup.</p>", 400);
  const available = new Set(rooms.map(({ name }) => name));
  const perms = {};
  for (const [field, value] of form) {
    if (field === "csrf" || field === "decision") continue;
    const name = field.slice(5);
    if (!field.startsWith("room_") || !available.has(name) || !["none", "read", "write"].includes(value) || Object.hasOwn(perms, name)) {
      return page("<p>Výběr místností se změnil. Otevři připojení znovu v ChatGPT.</p>", 400);
    }
    perms[name] = value;
  }
  if (!Object.values(perms).some((value) => value !== "none")) {
    return formPage(accountLabel, rooms, csrf, secret, "Vyber alespoň jednu místnost a u ní povol čtení nebo zápis.");
  }
  // The form ID also identifies the connection, so a repeated submission cannot grant access twice.
  try {
    return redirect(await finishOAuthAuthorization(db, url.origin, intent, id, connectionStatement(id, perms)));
  } catch (error) {
    if (error.code === "temporarily_unavailable" || error.code === "invalid_client") {
      return page("<p>Nepodařilo se ověřit připojení od OpenAI. Vrať se do ChatGPT a zkus připojení později.</p>", 503);
    }
    if (String(error.message).includes("UNIQUE constraint failed: ai_connections.id")) {
      return page("<p>Toto potvrzení už bylo použito. Vrať se do ChatGPT.</p>", 409);
    }
    throw error;
  }
}
