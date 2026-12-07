import assert from "node:assert/strict";

export async function checkClientJournal(page, callTool) {
  const title = "Zápis od připojené AI";
  const text = "Zkouška zápisu přes osobní klíč.";
  const draft = "Tohle si ještě píšu.";
  const journal = page.locator('[data-room="denik"]');
  const editor = journal.locator('.tm-rich[contenteditable="true"]');
  const openJournal = async () => {
    await page.locator(".tm-page-title").first().waitFor();
    if (!await journal.isVisible()) {
      await page.getByRole("button", { name: /Nabídka Vše/ }).click();
      await page.locator(".tm-sidebar").getByRole("button", { name: "Deník", exact: true }).click();
    }
    await journal.locator(".tm-page-title").waitFor();
  };
  await page.bringToFront();
  await openJournal();
  await editor.fill(draft);
  await editor.blur();

  const date = await page.evaluate(() => new Intl.DateTimeFormat("sv-SE").format(new Date()));
  const result = await callTool("create_record", { room: "denik", fields: { title, text, date } });
  assert.equal(result.status, "pending");
  assert.ok(result.id && Number.isSafeInteger(result.seq));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  const row = journal.locator('.tm-dnolist button[data-pick="' + result.id + '"]');
  const checkRendered = async () => {
    await row.getByText(title, { exact: true }).waitFor({ timeout: 45000 });
    assert.equal(await row.count(), 1);
    await row.click();
    const dialog = page.getByRole("dialog", { name: /^Deník/ });
    const detail = dialog.locator('[data-card-journal="' + result.id + '"]');
    const titleInput = detail.locator('input[data-guide="denik.write"]');
    await titleInput.waitFor();
    assert.equal(await titleInput.inputValue(), title);
    const body = detail.locator('.tm-rich[contenteditable="true"]');
    await body.filter({ hasText: text }).waitFor();
    assert.equal((await body.innerText()).trim(), text);
    await dialog.getByRole("button", { name: "Zavřít", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    assert.ok(await editor.isVisible() && (await editor.innerText()).includes(draft));
  };
  await checkRendered();
  const deadline = Date.now() + 45000;
  for (;;) {
    const history = await callTool("changes_list", {});
    if (history.changes.some(change => change.seq === result.seq && change.status === "applied")) break;
    assert.ok(Date.now() < deadline, "the client persisted and acknowledged the AI entry");
    await new Promise(resolve => setTimeout(resolve, 600));
  }
  await page.reload({ waitUntil: "domcontentloaded" });
  await openJournal();
  await checkRendered();
}
