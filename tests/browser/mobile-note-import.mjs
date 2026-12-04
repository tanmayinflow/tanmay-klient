// Build the application, then run with playwright-core and its WebKit installed.
import assert from "node:assert/strict";
import { webkit, devices } from "playwright-core";
import { createServer, state } from "./server.mjs";
import worker from "../../worker/index.js";
import { makeEnv } from "../helpers/env.js";

const title = "Mobile file import";
const original = "Text already in the note.";
const added = "Text selected through the file chooser.";
const doc = {
  coll: {
    guideVersion: 999, nbImported: true, jImported: true, journal: [],
    modules: ["praxe", "denik", "zapisnik"],
    notebook: [{ id: "mobile-file-note", date: "2026-12-01", title, text: original, tags: [] }],
  },
  edits: {},
};
const client = !!state.me;
const email = "writer@example.test";
const origin = client ? "https://client.example.test" : "https://app.example.test";
const env = makeEnv({ OWNER_EMAIL: email });
const api = (path, method = "GET", body, headers = {}) => worker.fetch(new Request(origin + path, {
  method, body, headers: { ...headers, origin, "cf-access-authenticated-user-email": email },
}), env, {});
const jsonHeaders = { "content-type": "application/json" };
await api("/api/me");
if (client) assert.ok((await api("/api/join", "POST", JSON.stringify({ word: env.INVITE_WORD }), jsonHeaders)).ok);
assert.ok((await api("/api/state", "PUT", JSON.stringify({ doc }), jsonHeaders)).ok);

const server = createServer();
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await webkit.launch({ executablePath: process.env.WEBKIT_PATH || undefined });
  const context = await browser.newContext({ ...devices["iPhone 13"], serviceWorkers: "block" });
  await context.addInitScript(() => {
    localStorage.setItem("tm-lang", "en");
    localStorage.setItem("tmGuideVersion", "999");
  });
  const page = await context.newPage();
  await page.route("**/api/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const reply = await api(url.pathname + url.search, request.method(), request.postDataBuffer(), request.headers());
    await route.fulfill({ status: reply.status, headers: Object.fromEntries(reply.headers), body: Buffer.from(await reply.arrayBuffer()) });
  });
  page.setDefaultTimeout(7500);
  await page.goto(`http://127.0.0.1:${server.address().port}/?open=zapisnik`);
  const note = page.getByText(title, { exact: true }).first();
  await note.waitFor({ timeout: 5000 }).catch(async () => {
    await page.getByRole("button", { name: "Notebook", exact: true }).last().tap();
  });
  await note.tap();
  const editor = page.locator('.tm-rich[contenteditable="true"]:visible').last();
  if (!await editor.isVisible()) await page.getByRole("button", { name: "Write", exact: true }).tap();
  await editor.tap();
  await page.getByRole("button", { name: /Help with the text|Typesetter ·/ }).tap();
  const action = page.getByText("From a file · turn it into text", { exact: true });
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), action.tap()]);
  assert.equal(await chooser.element().getAttribute("data-tm-soubor"), "1");
  await chooser.setFiles({ name: "note.txt", mimeType: "text/plain", buffer: Buffer.from(added) });
  await page.locator('[data-tm-prevod="hotovo"]').waitFor();
  const result = await editor.innerText();
  assert.ok(result.includes(original) && result.includes(added));
  console.log("PASS · mobile touch opens the document chooser and imports into the existing note");
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
