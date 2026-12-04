// Build the application, then run with playwright-core and its WebKit installed.
import assert from "node:assert/strict";
import { webkit, devices } from "playwright-core";
import { createServer, state } from "./server.mjs";
import worker from "../../worker/index.js";
import { makeEnv } from "../helpers/env.js";

const title = "Mobile file import";
const original = "Text already in the note.";
const imageId = "mobile-figure";
const attachmentName = "mobile-document.pdf";
const added = "Text selected through the file chooser.";
const doc = {
  coll: {
    guideVersion: 999, nbImported: true, jImported: true, journal: [],
    modules: ["praxe", "denik", "zapisnik"],
    notebook: [{
      id: "mobile-file-note", date: "2026-12-01", title, tags: [],
      text: original + "\n!img(" + imageId + "|120)\nLast paragraph.",
      att: [{ id: "mobile-document", name: attachmentName, type: "application/pdf", size: 12, r2: true }],
    }],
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
async function waitForSaved(check) {
  for (let attempt = 0; attempt < 45; attempt++) {
    const saved = (await (await api("/api/state")).json()).doc?.coll?.notebook?.find(n => n.id === "mobile-file-note");
    if (saved && check(saved)) return;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  assert.fail("note changes did not reach persisted state");
}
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
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/api/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const reply = await api(url.pathname + url.search, request.method(), request.postDataBuffer(), request.headers());
    await route.fulfill({ status: reply.status, headers: Object.fromEntries(reply.headers), body: Buffer.from(await reply.arrayBuffer()) });
  });
  await page.route(/\/api\/files\/mobile-figure(?:\?|$)/, route => route.fulfill({
    contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9lH18AAAAASUVORK5CYII=", "base64"),
  }));
  page.setDefaultTimeout(7500);
  await page.goto(`http://127.0.0.1:${server.address().port}/?open=zapisnik`);
  const note = page.getByText(title, { exact: true }).first();
  await note.waitFor({ timeout: 5000 }).catch(async () => {
    await page.getByRole("button", { name: "Notebook", exact: true }).last().tap();
  });
  await note.tap();
  const editor = page.locator('.tm-rich[contenteditable="true"]:visible').last();
  if (!await editor.isVisible()) await page.getByRole("button", { name: "Write", exact: true }).tap();
  const file = page.getByText(attachmentName, { exact: true }).filter({ visible: true }).last();
  const fileBox = await file.boundingBox();
  const editorBox = await editor.boundingBox();
  assert.ok(fileBox && editorBox && fileBox.y + fileBox.height <= editorBox.y, "attachments precede the editor");

  const figure = editor.locator('figure[data-img="' + imageId + '"]');
  const hold = async () => {
    await figure.scrollIntoViewIfNeeded();
    const box = await figure.boundingBox();
    const point = { pointerType: "touch", isPrimary: true, pointerId: 7, clientX: box.x + 12, clientY: box.y + 8 };
    await figure.dispatchEvent("pointerdown", point);
    await figure.getByRole("button", { name: "Move image up" }).waitFor();
    await figure.dispatchEvent("pointerup", point);
  };
  await hold();
  const buttons = figure.getByRole("button");
  assert.equal(await buttons.count(), 5);
  for (const button of await buttons.all()) {
    const accessible = await button.evaluate(b => {
      const box = b.getBoundingClientRect();
      const middle = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return box.width >= 44 && box.height >= 44 && b.contains(middle);
    });
    assert.ok(accessible, "each tool is visible, unobstructed, and large enough to tap");
  }
  await figure.getByRole("button", { name: "Make image larger" }).tap();
  assert.equal(await figure.getAttribute("data-w"), "180");
  await figure.getByRole("button", { name: "Move image up" }).tap();
  assert.equal(await figure.evaluate(f => f.previousElementSibling), null);
  await waitForSaved(n => n.text.startsWith("!img(" + imageId + "|180)") && n.att?.[0]?.name === attachmentName);
  await hold();
  await figure.getByRole("button", { name: "Make image smaller" }).tap();
  await figure.getByRole("button", { name: "Move image down" }).tap();
  assert.equal(await figure.evaluate(f => f.previousElementSibling.textContent), original);
  await hold();
  await figure.getByRole("button", { name: "Remove image" }).tap();
  assert.equal(await figure.count(), 0);
  await editor.tap();
  await page.getByRole("button", { name: /Help with the text|Typesetter ·/ }).tap();
  const action = page.getByText("From a file · turn it into text", { exact: true });
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), action.tap()]);
  assert.equal(await chooser.element().getAttribute("data-tm-soubor"), "1");
  await chooser.setFiles({ name: "note.txt", mimeType: "text/plain", buffer: Buffer.from(added) });
  await page.locator('[data-tm-prevod="hotovo"]').waitFor();
  const result = await editor.innerText();
  assert.ok(result.includes(original) && result.includes(added));
  await waitForSaved(n => !n.text.includes(imageId) && n.text.includes(added) && n.att?.[0]?.name === attachmentName);
  assert.deepEqual(errors, []);
  console.log("PASS · mobile touch opens the document chooser and imports into the existing note");
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
