// Run in either application after npm run browser:setup and npm run build.
// The built SPA talks to its own production Worker with an in-memory test account.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { createServer, state } from "./server.mjs";
import { makeEnv } from "../helpers/env.js";
import worker from "../../worker/index.js";
import { oauthServerMetadata } from "../../worker/mcp/oauth.js";
import { checkChatGptConsent } from "./chatgpt-consent.mjs";

const client = Boolean(state.me);
const email = "assistant-settings@example.test";
const env = makeEnv({ OWNER_EMAIL: email });
const server = createServer();
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;

async function fixture(path, { method = "GET", headers = {}, body, publicMcp = false } = {}) {
  const h = new Headers(headers);
  if (!publicMcp) h.set("cf-access-authenticated-user-email", email);
  return worker.fetch(new Request(origin + path, { method, headers: h, body }), env, { waitUntil() {} });
}

async function rpcRequest(token, method, params) {
  return fixture("/api/mcp", {
    publicMcp: true, method: "POST",
    headers: { authorization: "Bearer " + token, accept: "application/json, text/event-stream", "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
}

async function rpcStatus(token) {
  const response = await rpcRequest(token, "tools/list", {});
  if (response.ok) assert.match(await response.text(), /app_overview/, "a real MCP tool is available");
  return response.status;
}

async function callTool(token, name, args) {
  const response = await rpcRequest(token, "tools/call", { name, arguments: args });
  assert.ok(response.ok, "the tool call was accepted");
  const text = await response.text();
  const body = response.headers.get("content-type")?.includes("text/event-stream")
    ? text.split("\n").find(line => line.startsWith("data: ")).slice(6)
    : text;
  const message = JSON.parse(body);
  assert.ok(message.result && !message.result.isError, "the MCP tool returned a result");
  return JSON.parse(message.result.content[0].text);
}

async function openSettings(page) {
  await page.locator(".tm-page-title").first().waitFor();
  await page.getByRole("button", { name: /Nabídka Vše/ }).click();
  await page.getByRole("button", { name: "Nastavení", exact: true }).click();
  // Připojení AI je od 2026-12-10 součástí sekce Účet: říká, kdo má k účtu přístup.
  const section = page.getByRole("button", { name: "Účet", exact: true });
  if (await section.getAttribute("aria-expanded") !== "true") await section.tap();
  return page.getByTestId("ai-settings");
}

async function disclose(panel, label) {
  const button = panel.getByRole("button", { name: label });
  if (await button.getAttribute("aria-expanded") !== "true") await button.tap();
}

async function openConnection(page, name) {
  const panel = await openSettings(page);
  await disclose(panel, /^Připojení a oprávnění/);
  await disclose(panel, new RegExp(name));
  return panel;
}

let browser;
try {
  const productionOrigin = client ? "https://klient.tanmaypractice.com" : "https://app.tanmaypractice.com";
  const discovery = await fetch(origin + "/.well-known/oauth-authorization-server");
  assert.equal(discovery.status, 200);
  assert.deepEqual(await discovery.json(), oauthServerMetadata(productionOrigin), "the built site serves this application's discovery document");
  const assetHeaders = await readFile(new URL("../../dist/_headers", import.meta.url), "utf8");
  assert.match(assetHeaders, /^\/\.well-known\/oauth-authorization-server\r?\n[ \t]+Content-Type:[ \t]*application\/json\b/im);
  const jsonHeaders = { "content-type": "application/json", origin };
  await fixture("/api/me");
  if (client) {
    const join = await fixture("/api/join", { method: "POST", headers: jsonHeaders, body: JSON.stringify({ word: env.INVITE_WORD }) });
    assert.ok(join.ok, "the isolated test client joined");
  }
  const doc = { coll: { modules: ["denik", "zapisnik"], notebook: [], journal: [], nbImported: true, jImported: true }, edits: {} };
  const seed = await fixture("/api/state", { method: "PUT", headers: jsonHeaders, body: JSON.stringify({ doc }) });
  assert.ok(seed.ok, "the fixture has Notebook enabled");
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--no-sandbox"] });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block",
    permissions: ["clipboard-read", "clipboard-write"],
  });
  await context.addInitScript(fixtureOrigin => {
    if (location.origin !== fixtureOrigin) return;
    localStorage.setItem("tm-lang", "cs");
    localStorage.setItem("tmGuideVersion", "999");
  }, origin);
  const errors = [];
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", error => errors.push(error.message));
  let failAdminOnce = true;
  await context.route("**/api/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (failAdminOnce && url.pathname === "/api/ai/admin" && request.method() === "GET") {
      failAdminOnce = false;
      return route.fulfill({ status: 503, json: { ok: false, code: "unavailable" } });
    }
    const reply = await fixture(url.pathname + url.search, {
      method: request.method(), headers: request.headers(), body: request.postDataBuffer() || undefined,
    });
    return route.fulfill({ status: reply.status, headers: Object.fromEntries(reply.headers), body: Buffer.from(await reply.arrayBuffer()) });
  });
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  const panel = await openSettings(page);
  await panel.getByRole("button", { name: /znovu/i }).tap();
  await disclose(panel, /^Připojit asistenta/);
  const provider = panel.getByRole("combobox", { name: /^Asistent/ });
  await provider.selectOption("mistral");
  await panel.locator("summary").filter({ hasText: "Postup pro Mistral Vibe" }).tap();
  await panel.getByRole("link", { name: "Otevři Mistral Vibe" }).waitFor();
  await provider.selectOption("chatgpt");
  await panel.locator("summary").filter({ hasText: "Postup pro ChatGPT" }).tap();
  const plugins = panel.getByRole("link", { name: "Pluginy v ChatGPT" });
  assert.equal(await plugins.getAttribute("href"), "https://chatgpt.com/plugins");
  await panel.getByText(/Ověřování ponech OAuth/).waitFor();
  await panel.getByRole("button", { name: "Kopírovat adresu", exact: true }).tap();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), origin + "/api/mcp", "ChatGPT receives this account’s server address");
  assert.equal(await panel.getByRole("button", { name: "Vytvořit klíč" }).count(), 0, "ChatGPT connects through OAuth without creating a key");
  await panel.locator("summary").filter({ hasText: "Jak ověřit spojení" }).tap();
  await panel.getByText(/V novém chatu napiš @/).waitFor();
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1), "the expanded ChatGPT guide fits a phone");
  await provider.selectOption("other");
  await panel.locator("summary").filter({ hasText: "Postup pro jiného asistenta" }).tap();
  await panel.getByText(/HTTP hlavičky/).waitFor();
  await provider.selectOption("claude");
  const guide = panel.getByRole("link", { name: /Otevři konektory/ });
  if (!await guide.isVisible()) await panel.locator("summary").filter({ hasText: "Postup pro Claude" }).tap();
  assert.equal(await guide.getAttribute("href"), "https://claude.ai/customize/connectors");
  await panel.getByRole("button", { name: "Kopírovat adresu", exact: true }).tap();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), origin + "/api/mcp");

  const name = "Mobilní zkouška";
  await panel.getByRole("textbox", { name: "Název připojení" }).fill(name);
  await panel.getByRole("button", { name: "Vytvořit klíč" }).tap();
  await panel.getByRole("button", { name: "Kopírovat klíč" }).tap();
  const token = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(/^tm_[A-Za-z0-9_-]+$/.test(token), "copy returns a raw one-time key");
  assert.equal(await rpcStatus(token), 200);
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1), "settings fit phone width with the generated key");
  assert.ok(await page.evaluate(key => [localStorage, sessionStorage].every(storage =>
    Object.values(storage).every(value => !String(value).includes(key))), token), "the key is absent from browser storage");

  await page.reload({ waitUntil: "domcontentloaded" });
  const reopened = await openConnection(page, name);
  assert.equal(await reopened.getByLabel("Přístupový klíč").count(), 0, "the one-time key input is removed on reload");
  const permission = reopened.getByRole("combobox", { name: /Zápisník/ });
  const update = page.waitForResponse(r => r.url().includes("/api/ai/admin/connections/") && r.request().method() === "POST");
  await permission.selectOption("write");
  assert.ok((await update).ok(), "per-room changes reach the application Worker");
  if (client) {
    const journalPermission = reopened.getByRole("combobox", { name: /Deník/ });
    const journalUpdate = page.waitForResponse(r => r.url().includes("/api/ai/admin/connections/") && r.request().method() === "POST");
    await journalPermission.selectOption("write");
    assert.ok((await journalUpdate).ok(), "the test client grants write access to their own journal");
    const settings = page.getByRole("dialog", { name: "Nastavení", exact: true });
    const applicationUrl = page.url();
    await page.goBack();
    await settings.waitFor({ state: "hidden" });
    assert.equal(page.url(), applicationUrl, "Back closes Settings inside the application");
    const { checkClientJournal } = await import("./client-ai-journal.mjs");
    await checkClientJournal(page, (tool, args) => callTool(token, tool, args));
    await openConnection(page, name);
  }
  await reopened.getByRole("button", { name: "Odpojit asistenta" }).tap();
  assert.equal(await rpcStatus(token), 200, "the first tap requests confirmation");
  const revoke = page.waitForResponse(r => r.url().includes("/api/ai/admin/connections/") && r.request().method() === "POST");
  await reopened.getByRole("button", { name: "Potvrdit odpojení" }).tap();
  assert.ok((await revoke).ok());
  assert.equal(await rpcStatus(token), 401, "a revoked key stops authenticating");
  assert.deepEqual(errors, [], "the built application had no page errors");
  await checkChatGptConsent(browser, worker, env, email);
  console.log("PASS mobile AI settings", client ? "(client)" : "(personal)");
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
