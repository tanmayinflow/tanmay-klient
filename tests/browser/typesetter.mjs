// SAZEČ A PŘEVOD TEXTU V PROHLÍŽEČI · skutečná aplikace, skutečný editor.
//
// Čisté funkce hlídá tests/typesetter.test.js. Tady se ptáme na to, co se
// v Node vyzkoušet nedá: schránka s formátem (web, Dokumenty Google, Word,
// kopie z jiné poznámky), holý text z PDF, převod souborů .docx a .pdf
// přes pdf.js ve vedlejším vlákně, hlášení chyb a Vrátit.
//
//   npm run build && node tests/browser/typesetter.mjs
import { createServer, state } from "./server.mjs";
import { readFileSync } from "node:fs";
import { zipBackupFiles } from "../../src/shared/product/completeBackup.js";

let chromium;
try { ({ chromium } = await import("playwright-core")); }
catch { console.log("SKIP · playwright-core není k dispozici"); process.exit(0); }

const EXE = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const PORT = Number(process.env.PORT || 8947);
const BASE = "http://localhost:" + PORT;
const FIX = new URL("./fixtures/typesetter/", import.meta.url);
const odtType = "application/vnd.oasis.opendocument.text";
const xml = '<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:xlink="http://www.w3.org/1999/xlink">'
  + '<office:automatic-styles><style:style style:name="T1"><style:text-properties fo:font-weight="bold"/></style:style></office:automatic-styles>'
  + '<office:body><office:text><text:h text:outline-level="1">Čtení z ODT</text:h>'
  + '<text:p>Žluťoučký <text:span text:style-name="T1">kůň</text:span> a příliš malý stůl.<office:annotation><text:p>Soukromá poznámka</text:p></office:annotation></text:p>'
  + '<text:list><text:list-item><text:p>První bod</text:p></text:list-item></text:list>'
  + '<text:p>&lt;script&gt;neprovádět&lt;/script&gt;<draw:image xlink:href="https://example.invalid/a.png"/></text:p>'
  + '</office:text></office:body></office:document-content>';
const odt = await zipBackupFiles([{ path: "mimetype", text: odtType }, { path: "content.xml", text: xml }]);
const odtFile = { name: "Čtení.ODT", mimeType: "application/octet-stream", buffer: Buffer.from(await odt.blob.arrayBuffer()) };

const R = []; let failed = 0;
const check = (n, ok, x = "") => { if (!ok) failed++; R.push((ok ? "PASS " : "FAIL ") + n + (x && !ok ? " — " + x : "")); };

const srv = createServer(); await new Promise((r) => srv.listen(PORT, r));
let browser;
try { browser = await chromium.launch({ executablePath: EXE, args: ["--no-sandbox"] }); }
catch (e) { console.log("SKIP · Chromium se nepodařilo spustit: " + e.message); srv.close(); process.exit(0); }

const otevri = async (viewport) => {
  state.doc = null; state.files.clear();
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(String(e).split("\n")[0]));
  await page.addInitScript(() => {
    localStorage.setItem("tm-lang", "cs");
    localStorage.setItem("tm-theme", "light");
    localStorage.setItem("tmGuideVersion", "999");
    if (!localStorage.getItem("tanmay_coll_v1")) localStorage.setItem("tanmay_coll_v1", JSON.stringify({ jImported: true, nbImported: true, journal: [], notebook: [{ id: "zk1", title: "Zkouška sazby", text: "", date: "2026-11-13", tags: [] }] }));
  });
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2200);
  await page.evaluate(() => { const b = [...document.querySelectorAll("button")].find((x) => (x.innerText || "").trim() === "Zápisník"); if (b) b.click(); });
  await page.waitForTimeout(900);
  await page.evaluate(() => { const e = [...document.querySelectorAll("*")].find((x) => x.children.length === 0 && (x.textContent || "").trim() === "Zkouška sazby"); if (e) e.click(); });
  await page.waitForTimeout(900);
  const write = page.getByRole("button", { name: "Psát", exact: true }).last();
  if (await write.isVisible()) await write.click();
  return { ctx, page, errs };
};

// bloky editoru, jak je vidí čtenář: druh + text
// Na stránce Zápisníku jsou dvě psací pole: formulář nové poznámky a otevřená poznámka.
// Otevřená poznámka leží v listu na konci dokumentu, proto se bere poslední.
const bloky = (page) => page.evaluate(() => {
  const el = [...document.querySelectorAll(".tm-rich")].pop(); if (!el) return null;
  return [...el.children].map((c) => {
    const k = c.tagName === "H1" ? "h1" : c.tagName === "H2" ? "h2" : c.tagName === "H3" ? "h3" : c.tagName === "FIGURE" ? "img"
      : c.getAttribute("data-chk") != null ? "chk" + c.getAttribute("data-chk") : c.getAttribute("data-ol") != null ? "ol" + c.getAttribute("data-ol") : c.getAttribute("data-ul") != null ? "ul"
      : c.getAttribute("data-qt") != null ? "qt" : c.getAttribute("data-hr") != null ? "hr" : "p";
    const kl = c.cloneNode(true); kl.querySelectorAll(".tm-mk,.tm-chk,.tm-hr").forEach((x) => x.remove());
    const t = (kl.textContent || "").trim();
    return k + (t ? "|" + t : "") + (c.style && c.style.textAlign === "center" ? "|stred" : "");
  }).filter((x) => x !== "p");
});
const html = (page) => page.evaluate(() => [...document.querySelectorAll(".tm-rich")].pop().innerHTML);
const vymaz = async (page) => {
  await page.locator(".tm-rich").last().click();
  // prázdná poznámka s jedním obyčejným odstavcem · stejný stav jako po otevření nové
  await page.evaluate(() => { const el = [...document.querySelectorAll(".tm-rich")].pop(); el.innerHTML = "<div><br></div>"; el.dispatchEvent(new InputEvent("input", { bubbles: true })); const r = document.createRange(); r.setStart(el.firstChild, 0); r.collapse(true); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); });
  await page.waitForTimeout(120);
};
const vloz = (page, data) => page.evaluate((d) => {
  const el = [...document.querySelectorAll(".tm-rich")].pop();
  el.focus();
  const dt = new DataTransfer();
  if (d.html) dt.setData("text/html", d.html);
  if (d.text != null) dt.setData("text/plain", d.text);
  el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
}, data);
// Ctrl+Shift+V · jen stisk kláves, skutečnou schránku zkouška nemá
const bezFormatu = (page) => page.evaluate(() => [...document.querySelectorAll(".tm-rich")].pop().dispatchEvent(new KeyboardEvent("keydown", { key: "V", code: "KeyV", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })));
const klik = (page, text) => page.evaluate((t) => { const b = [...document.querySelectorAll("button")].find((x) => (x.innerText || "").trim() === t); if (!b) return false; b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true })); b.click(); return true; }, text);
const hlaseni = (page) => page.evaluate(() => { const b = [...document.querySelectorAll("[data-tm-prevod]")].pop(); return b ? { stav: b.getAttribute("data-tm-prevod"), text: (b.innerText || "").trim() } : null; });
const nahraj = async (page, jmeno, typ) => {
  await page.locator('input[data-tm-soubor="1"]').last().setInputFiles({ name: jmeno.split("/").pop(), mimeType: typ, buffer: readFileSync(new URL(jmeno, FIX)) });
  for (let i = 0; i < 80; i++) { await page.waitForTimeout(250); const h = await hlaseni(page); if (h && h.stav !== "cte") return h; }
  return await hlaseni(page);
};

const nahrajPdf = async (page, jmeno) => {
  await page.locator('input[data-tm-pdf="1"]').last().setInputFiles({ name: jmeno, mimeType: "application/pdf", buffer: readFileSync(new URL(jmeno, FIX)) });
  for (let i = 0; i < 80; i++) { await page.waitForTimeout(250); const h = await hlaseni(page); if (h && (h.stav === "hotovo" || h.stav === "chyba")) return h; }
  return await hlaseni(page);
};
const naKonec = (page) => page.evaluate(() => { const el = [...document.querySelectorAll(".tm-rich")].pop(); el.focus(); const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); });

try {
  const { page, errs } = await otevri({ width: 1280, height: 800 });
  check("poznámka je otevřená a dá se do ní psát", await page.evaluate(() => { const e = [...document.querySelectorAll(".tm-rich")].pop(); return !!e && e.isContentEditable; }));
  await page.locator(".tm-rich").last().click();
  check("lišta nabízí Sazeče i převod ze souboru", await page.evaluate(() => { const t = [...document.querySelectorAll("button, label")].map((b) => (b.innerText || "").trim()); return t.includes("Sazeč") && t.includes("Ze souboru"); }));

  // ——— 1 · schránka s formátem z webu ———
  await vloz(page, { text: "x", html: '<meta charset="utf-8"><h1>Mobilita kyčlí</h1><p>Úvod s <strong>tučným</strong> a <em>kurzívou</em> a <a href="https://example.com">odkazem</a>.</p><h2>Cviky</h2><ul><li>Dřep</li><li>Výpad<ul><li>s rotací</li></ul></li></ul><ol><li>Zahřej se</li><li>Cvič</li></ol><blockquote><p>Tělo si pamatuje.</p></blockquote><hr><h4>Hluboký nadpis</h4><p>Konec.</p><script>window.__zle = 1</script>' });
  await page.waitForTimeout(200);
  let b = await bloky(page);
  check("web: nadpisy drží úroveň", b.includes("h1|Mobilita kyčlí") && b.includes("h2|Cviky") && b.includes("h3|Hluboký nadpis"), JSON.stringify(b));
  check("web: odrážky včetně vnořené, číslování, citace, čára", ["ul|Dřep", "ul|Výpad", "ul|s rotací", "ol1|Zahřej se", "ol2|Cvič", "qt|Tělo si pamatuje.", "hr"].every((x) => b.includes(x)), JSON.stringify(b));
  let h = await html(page);
  check("web: tučné a kurzíva zůstaly, odkaz je text", /<b>tučným<\/b>/.test(h) && /<i>kurzívou<\/i>/.test(h) && /odkazem\./.test(h));
  check("web: skript ze schránky se nespustil ani nevložil", await page.evaluate(() => !window.__zle && !document.querySelector(".tm-rich script")));

  // ——— 2 · Dokumenty Google: obal <b font-weight:normal>, velikost písma místo stylu ———
  await vymaz(page);
  await vloz(page, { text: "x", html: '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr"><span style="font-size:26pt;font-weight:400;white-space:pre-wrap;">Plán týdne</span></p><p dir="ltr"><span style="font-size:11pt;font-weight:700;white-space:pre-wrap;">Pondělí</span></p><p dir="ltr"><span style="font-size:11pt;font-weight:400;white-space:pre-wrap;">Silový trénink zaměřený na </span><span style="font-size:11pt;font-weight:700;white-space:pre-wrap;">dolní polovinu</span><span style="font-size:11pt;font-weight:400;white-space:pre-wrap;"> těla.</span></p><ul><li dir="ltr" style="list-style-type:disc;font-size:11pt;"><p dir="ltr" role="presentation"><span style="font-size:11pt;font-weight:400;">dřep</span></p></li><li dir="ltr" role="checkbox" aria-checked="true"><p role="presentation"><span style="font-size:11pt;">hotovo</span></p></li></ul></b>' });
  await page.waitForTimeout(200);
  b = await bloky(page); h = await html(page);
  check("Dokumenty: velké písmo je titulek, tučný řádek mezinadpis", b[0] === "h1|Plán týdne" && b.includes("h3|Pondělí"), JSON.stringify(b));
  check("Dokumenty: běžný text není celý tučný, tučná jen část", b.includes("p|Silový trénink zaměřený na dolní polovinu těla.") && /na <b>dolní polovinu<\/b> těla/.test(h), h.slice(0, 400));
  check("Dokumenty: odrážka a zaškrtnutý úkol", b.includes("ul|dřep") && b.includes("chk1|hotovo"), JSON.stringify(b));

  // ——— 3 · Word: titul a seznamy psané odstavci ———
  await vymaz(page);
  await vloz(page, { text: "x", html: "<html><body><!--StartFragment--><p class=MsoTitle>Zápis z lekce</p><p class=MsoNormal>První odstavec textu.</p><p class=MsoListParagraphCxSpFirst style='text-indent:-18.0pt;mso-list:l0 level1 lfo1'><span style='font-family:Symbol'><span style='mso-list:Ignore'>·<span style='font:7.0pt \"Times New Roman\"'>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; </span></span></span>o dechu</p><p class=MsoListParagraphCxSpLast style='mso-list:l0 level1 lfo1'><span style='mso-list:Ignore'>1.<span>&nbsp;&nbsp;&nbsp; </span></span>číslovaný bod</p><p class=MsoNormal>Druhý odstavec.</p><!--EndFragment--></body></html>" });
  await page.waitForTimeout(200);
  b = await bloky(page);
  check("Word: titul, odstavce a seznam", b[0] === "h1|Zápis z lekce" && b.includes("p|První odstavec textu.") && b.includes("ul|o dechu") && b.includes("ol1|číslovaný bod") && b.includes("p|Druhý odstavec."), JSON.stringify(b));

  // ——— 4 · kopie z jiné poznámky drží tvar ———
  await vymaz(page);
  await vloz(page, { text: "x", html: '<h2>Z jiné poznámky</h2><div data-ul="1"><span class="tm-mk" contenteditable="false">•</span>odrážka</div><div data-chk="1"><span class="tm-chk on" contenteditable="false">✓</span>hotový úkol</div><div data-qt="1">citace</div><div data-hr="1"><span class="tm-hr"></span></div><div style="text-align:center">obyčejný řádek</div>' });
  await page.waitForTimeout(200);
  b = await bloky(page);
  check("kopie mezi poznámkami: bloky zůstaly, značky se nezdvojily", JSON.stringify(b.slice(0, 5)) === JSON.stringify(["h2|Z jiné poznámky", "ul|odrážka", "chk1|hotový úkol", "qt|citace", "hr"]), JSON.stringify(b));

  // ——— 5 · holý text z PDF ———
  await vymaz(page);
  const pdfText = ["Proč na tom záleží",
    "Kyčelní kloub je kulový kloub s velkým rozsahem pohybu. Když rozsah chybí, tělo si ho",
    "bere jinde, nejčastěji v bederní páteři nebo v kolenou. Dlouhé sezení zkracuje flexory",
    "a oslabuje hýžďové svaly, což se pak projeví při dřepu i při chůzi do schodů.",
    "Druhý odstavec pokračuje další myšlenkou. Pravidelná práce s rozsahem pohybu pomáhá",
    "udržet klouby zdravé a snižuje riziko přetížení okolních struktur při sportu.",
    "ZÁKLADNÍ CVIKY", "• Hluboký dřep s oporou", "• Rotace vsedě"].join("\r\n");
  await vloz(page, { text: pdfText });
  await page.waitForTimeout(200);
  b = await bloky(page);
  check("PDF text: nadpis nad odstavcem i nadpis velkými", b.some((x) => /^h[23]\|Proč na tom záleží$/.test(x)) && b.includes("h2|ZÁKLADNÍ CVIKY"), JSON.stringify(b));
  check("PDF text: zalomené řádky jsou dva odstavce, ne šest řádků", b.filter((x) => x.startsWith("p|")).length === 2 && b.some((x) => /^p\|Kyčelní kloub.*do schodů\.$/.test(x)), JSON.stringify(b));
  check("PDF text: odrážky", b.includes("ul|Hluboký dřep s oporou") && b.includes("ul|Rotace vsedě"));

  // ——— 6 · jedno slovo patří do věty ———
  await vymaz(page);
  await page.keyboard.type("Dnes cvičím ");
  await vloz(page, { text: "dřep", html: '<h2 style="font-weight:700">dřep</h2>' });
  await page.keyboard.type(" a výpad");
  await page.waitForTimeout(150);
  b = await bloky(page); h = await html(page);
  check("slovo z nadpisu se vloží do věty bez nadpisu a bez tučného", b.length === 1 && b[0] === "p|Dnes cvičím dřep a výpad" && !/<b>|<h2/.test(h), JSON.stringify(b) + h);

  // ——— 7 · Ctrl+Shift+V vloží holý text ———
  await vymaz(page);
  await bezFormatu(page);
  await vloz(page, { text: "POZOR NADPIS\n1) bod", html: "<h1>POZOR NADPIS</h1><ol><li>bod</li></ol>" });
  await page.waitForTimeout(150);
  b = await bloky(page);
  check("Ctrl+Shift+V: bez formátu", b.length === 2 && b[0] === "p|POZOR NADPIS" && b[1] === "p|1) bod", JSON.stringify(b));

  // ——— 8 · Sazeč nad celou poznámkou ———
  await vymaz(page);
  await bezFormatu(page);
  await vloz(page, { text: "Ranní stránky\nCíl: klid\nČas: ráno\nCO MĚ DRŽÍ\n• dech\nPostup\n1) vstát\n2) dýchat" });
  await page.waitForTimeout(150);
  check("Sazeč: tlačítko je po ruce", await klik(page, "Sazeč"));
  await page.waitForTimeout(300);
  b = await bloky(page); h = await html(page);
  check("Sazeč: titulek, slovníček tučně, nadpisy a seznamy", b[0] === "h1|Ranní stránky" && /<b>Cíl:<\/b> klid/.test(h) && b.includes("h2|CO MĚ DRŽÍ") && b.includes("ul|dech") && b.some((x) => /^h[23]\|Postup$/.test(x)) && b.includes("ol1|vstát") && b.includes("ol2|dýchat"), JSON.stringify(b));
  const poPrvnim = h;
  await page.locator(".tm-rich").last().click(); await klik(page, "Sazeč"); await page.waitForTimeout(300);
  check("Sazeč: druhé spuštění nic nemění a řekne to", (await html(page)) === poPrvnim && /Už je vysázený/.test(await page.evaluate(() => document.body.innerText)));

  // ——— 9 · soubor Word ———
  await vymaz(page);
  let hl = await nahraj(page, "styled.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  b = await bloky(page); h = await html(page);
  check("Word soubor: převod doběhl", !!hl && hl.stav === "hotovo", JSON.stringify(hl));
  check("Word soubor: Název a Nadpisy 1–3", b[0] === "h1|Mobilita kyčlí" && b.includes("h2|Proč na tom záleží") && b.includes("h3|Základní cviky") && b.includes("h3|Poznámka k dýchání"), JSON.stringify(b));
  check("Word soubor: seznamy, citace, střed, tabulka po řádcích", ["ul|Hluboký dřep s oporou", "ol1|Zahřej se pět minut chůzí.", "ol3|Opakuj dvakrát až třikrát.", "qt|Tělo si pamatuje to, co děláš často.", "p|Vycentrovaný závěr|stred", "p|Cvik | Čas", "p|Dřep | 30 s"].every((x) => b.includes(x)), JSON.stringify(b));
  check("Word soubor: tučné a kurzíva uvnitř odstavce", /<b>Tohle je tučná část\.<\/b>/.test(h) && /<i>kurzíva<\/i>/.test(h));
  check("Word soubor: Vrátit vrátí prázdnou poznámku", (await klik(page, "Vrátit")) && (await page.waitForTimeout(200), (await bloky(page)).length === 0));

  hl = await nahraj(page, "plain.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  b = await bloky(page);
  check("Word bez stylů: velké písmo titulek, tučné řádky mezinadpisy", b[0] === "h1|Plán týdne" && b.includes("h3|Pondělí") && b.includes("h3|Úterý") && b.filter((x) => x.startsWith("p|")).length === 2, JSON.stringify(b));

  // ——— 10 · soubor PDF · pdf.js ve vedlejším vlákně ———
  await page.locator(".tm-rich").last().click(); await page.keyboard.press("Control+End");
  hl = await nahraj(page, "styled.pdf", "application/pdf");
  b = await bloky(page); h = await html(page);
  check("PDF: převod doběhl", !!hl && hl.stav === "hotovo", JSON.stringify(hl));
  const odPdf = b.lastIndexOf("h1|Mobilita kyčlí");
  check("PDF: přidá se za dosavadní text, nic nepřepíše", b[0] === "h1|Plán týdne" && odPdf > 0, JSON.stringify(b));
  const p = b.slice(odPdf);
  check("PDF: nadpisy podle velikosti písma", p.includes("h2|Proč na tom záleží") && p.includes("h3|Základní cviky") && p.includes("h3|Postup") && p.includes("h3|Poznámka k dýchání"), JSON.stringify(p));
  check("PDF: řádky slepené do odstavců, seznamy a číslování", p.some((x) => /^p\|Kyčelní kloub je kulový.*chůzi do schodů\.$/.test(x)) && p.includes("ul|Rotace 90/90 vsedě") && p.includes("ol2|Každý cvik drž třicet vteřin."), JSON.stringify(p));
  check("PDF: tučné a kurzíva podle řezu písma", /<b>Tohle je tučná část\.<\/b>/.test(h) && /<i>kurzíva<\/i>/.test(h));
  check("PDF: knihovna přišla zvlášť a jen teď", await page.evaluate(() => performance.getEntriesByType("resource").some((r) => /pdfText-.*\.js/.test(r.name)) && performance.getEntriesByType("resource").some((r) => /pdf\.worker.*\.js/.test(r.name))));

  // ——— 11 · chyby říká lidsky a text nechá být ———
  const pred = await html(page);
  hl = await nahraj(page, "scan.pdf", "application/pdf");
  check("sken bez textu: řekne to a nic nezmění", !!hl && hl.stav === "chyba" && /není text/.test(hl.text) && (await html(page)) === pred, JSON.stringify(hl));
  await page.locator('input[data-tm-soubor="1"]').last().setInputFiles({ name: "stary.doc", mimeType: "application/msword", buffer: Buffer.from("x") });
  await page.waitForTimeout(400); hl = await hlaseni(page);
  check("starý .doc: poradí uložit jako .docx nebo PDF", !!hl && hl.stav === "chyba" && /\.docx nebo PDF/.test(hl.text), JSON.stringify(hl));
  await page.locator('input[data-tm-soubor="1"]').last().setInputFiles({ name: "rozbity.docx", mimeType: "", buffer: Buffer.from("tohle neni zip") });
  await page.waitForTimeout(400); hl = await hlaseni(page);
  check("poškozený soubor: hlášení místo pádu", !!hl && hl.stav === "chyba" && /nepodařilo přečíst/.test(hl.text), JSON.stringify(hl));
  await page.locator('input[data-tm-soubor="1"]').last().setInputFiles({ name: "poznamky.md", mimeType: "text/markdown", buffer: Buffer.from("# Z markdownu\n\n#### hluboko\n* bod\n\nText s __tučným__ slovem.") });
  await page.waitForTimeout(500);
  b = await bloky(page);
  check("Markdown soubor: značky se převedou", b.includes("h1|Z markdownu") && b.includes("h3|hluboko") && b.includes("ul|bod") && /<b>tučným<\/b>/.test(await html(page)), JSON.stringify(b.slice(-5)));
  check("bez chyb na stránce", errs.length === 0, errs.join(" ; "));
  await page.context().close();

  // ——— 12 · text zkopírovaný z PDF dostane formát ze souboru ———
  // Prohlížeč PDF dává do schránky jen holý text, jinak zalomený než v souboru.
  const d = await otevri({ width: 1280, height: 800 });
  await d.page.locator(".tm-rich").last().click();
  const zPdf = ["pohyb i pro silový trénink. Tohle je tučná část. A tohle je kurzíva.", "Proč na tom záleží",
    "Kyčelní kloub je kulový kloub s velkým rozsahem pohybu. Když rozsah chybí, tělo si ho bere jinde, nejčastěji v",
    "bederní páteři nebo v kolenou. Dlouhé sezení zkracuje flexory a oslabuje hýžďové svaly, což se pak projeví při",
    "dřepu, výpadu i při chůzi do schodů.",
    "Druhý odstavec pokračuje další myšlenkou. Pravidelná práce s rozsahem pohybu pomáhá udržet klouby zdravé a",
    "snižuje riziko přetížení okolních struktur při sportu i v běžném životě.",
    "Základní cviky", "• Hluboký dřep s oporou", "• Rotace 90/90 vsedě"].join("\r\n");
  await vloz(d.page, { text: zPdf });
  await d.page.waitForTimeout(250);
  hl = await hlaseni(d.page); h = await html(d.page);
  check("z PDF: holý text se vloží hned a aplikace nabídne výběr PDF", !!hl && hl.stav === "nabidka" && /Vybrat PDF/.test(hl.text) && !/<b>/.test(h) && /Kyčelní kloub/.test(h), JSON.stringify(hl));
  hl = await nahrajPdf(d.page, "styled.pdf");
  b = await bloky(d.page); h = await html(d.page);
  check("z PDF: po výběru souboru je formát doplněný", !!hl && hl.stav === "hotovo" && /styled\.pdf/.test(hl.text), JSON.stringify(hl));
  check("z PDF: nadpisy mají úroveň ze souboru", b.includes("h2|Proč na tom záleží") && b.includes("h3|Základní cviky"), JSON.stringify(b));
  check("z PDF: tučné, kurzíva, odstavce a odrážky", /<b>Tohle je tučná část\.<\/b>/.test(h) && /<i>kurzíva<\/i>/.test(h) && b.includes("ul|Rotace 90/90 vsedě") && b.some((x) => /^p\|Kyčelní kloub.*do schodů\.$/.test(x)) && b.some((x) => /^p\|Druhý odstavec.*běžném životě\.$/.test(x)), JSON.stringify(b));
  check("z PDF: text se vyměnil, nezdvojil, a začíná přesně tam, kde výběr", (h.match(/Proč na tom záleží/g) || []).length === 1 && b[0].startsWith("p|pohyb i pro silový trénink."), JSON.stringify(b.slice(0, 2)));

  // další kus z téhož PDF · aplikace si soubor pamatuje, formát přijde rovnou
  await naKonec(d.page);
  await vloz(d.page, { text: "Poznámka k dýchání\r\nDýchej nosem a s výdechem povol." });
  await d.page.waitForTimeout(250);
  hl = await hlaseni(d.page); b = await bloky(d.page);
  check("z PDF: další kus dostane formát sám", !!hl && hl.stav === "hotovo" && b.includes("h3|Poznámka k dýchání") && b[b.length - 1] === "p|Dýchej nosem a s výdechem povol.", JSON.stringify([hl, b.slice(-3)]));
  check("z PDF: Vrátit odebere jen ten další kus", (await klik(d.page, "Vrátit")) && (await d.page.waitForTimeout(200), b = await bloky(d.page), !b.includes("h3|Poznámka k dýchání") && b.includes("h2|Proč na tom záleží")), JSON.stringify(b.slice(-3)));
  // kousek věty s tučným slovem patří do řádku, kde stojí kurzor
  await naKonec(d.page);
  await d.page.keyboard.press("Enter"); await d.page.keyboard.type("Viz: ");
  await vloz(d.page, { text: "Tohle je tučná část. A tohle je kurzíva." });
  await d.page.waitForTimeout(200);
  b = await bloky(d.page); h = await html(d.page);
  check("z PDF: kousek věty zůstane v řádku a nese tučné", /\|Viz: Tohle je tučná část\. A tohle je kurzíva\.$/.test(b[b.length - 1]) && (h.match(/<b>Tohle je tučná část\.<\/b>/g) || []).length === 2, JSON.stringify(b.slice(-2)));
  // text, který v žádném známém PDF není
  await naKonec(d.page);
  const cizi = "Tenhle odstavec v souboru není a nikdy nebyl,\r\ntakže ho aplikace nemá kde najít a nechá ho být.\r\nJe to obyčejný holý text o třech řádcích.";
  await vloz(d.page, { text: cizi });
  await d.page.waitForTimeout(250);
  hl = await hlaseni(d.page);
  const predCizim = await html(d.page);
  check("z PDF: cizí text se vloží holý a znovu nabídne výběr", !!hl && hl.stav === "nabidka" && /Tenhle odstavec/.test(predCizim), JSON.stringify(hl));
  hl = await nahrajPdf(d.page, "styled.pdf");
  check("z PDF: když v souboru není, řekne to a text nechá být", !!hl && hl.stav === "chyba" && /nenašel/.test(hl.text) && (await html(d.page)) === predCizim, JSON.stringify(hl));
  hl = await nahrajPdf(d.page, "scan.pdf");
  check("z PDF: sken ohlásí lidsky", !!hl && hl.stav === "chyba" && /není text/.test(hl.text), JSON.stringify(hl));
  check("z PDF: bez chyb na stránce", d.errs.length === 0, d.errs.join(" ; "));
  await d.page.context().close();

  // ——— 13 · telefon: převod je v listu Pomoc s textem ———
  const m = await otevri({ width: 390, height: 844 });
  await m.page.locator(".tm-rich").last().click().catch(() => {});
  await m.page.waitForTimeout(400);
  const otevrel = await m.page.evaluate(() => { const b = [...document.querySelectorAll('button[aria-label^="Sazeč"],button[aria-label^="Pomoc s textem"]')][0]; if (!b) return false; ["pointerdown", "pointerup"].forEach((t) => b.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 1 }))); b.click(); return true; });
  await m.page.waitForTimeout(400);
  const txt = await m.page.evaluate(() => document.body.innerText);
  check("telefon: list nabízí Sazeče i Ze souboru", otevrel && /Sazeč · rozsadit text/.test(txt) && /Ze souboru · převést na text/.test(txt), String(otevrel));
  check("telefon: převod nabízí PDF, Word, ODT, RTF i EPUB", await m.page.evaluate(() => { const i = document.querySelector('input[data-tm-soubor="1"]'); return !!i && [".pdf", ".docx", ".odt", ".rtf", ".epub"].every(ext => i.accept.includes(ext)); }));
  check("telefon: bez chyb na stránce", m.errs.length === 0, m.errs.join(" ; "));
  await m.ctx.close();

  // Stejný dokument jako čitelná příloha a jako text poznámky. Mobilní
  // poskytovatel souboru hlásí jen obecný typ, rozhoduje přípona.
  const phone = await otevri({ width: 440, height: 956 });
  const doc = phone.page;
  await doc.locator('input[aria-label="Soubor v příloze"]').last().setInputFiles(odtFile);
  await doc.locator('button[title="Otevřít dokument"]:visible').last().click({ timeout: 5000 });
  await doc.locator('.tm-document-prose h1').first().waitFor({ timeout: 5000 });
  check("ODT: čtečka zobrazí český text, nadpis, zvýraznění i seznam", await doc.evaluate(() => {
    const body = document.querySelector(".tm-document-prose");
    return body.querySelector("h1")?.textContent === "Čtení z ODT" && body.querySelector("strong")?.textContent === "kůň" && body.querySelector("li")?.textContent === "První bod";
  }));
  check("ODT: bez metadat, skriptů a vzdálených obrázků", await doc.evaluate(() => {
    const body = document.querySelector(".tm-document-prose");
    return !body.querySelector("img,script") && !body.textContent.includes("Soukromá poznámka") && body.textContent.includes("<script>neprovádět</script>");
  }));
  await doc.locator(".tm-document-menu-toggle").click();
  check("ODT: původní soubor zůstává ke stažení beze změn", await doc.evaluate(async expected => {
    const url = document.querySelector(".tm-document-sheet a[download]")?.href;
    if (!url) return false;
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    return bytes.length === expected.length && bytes.every((b, i) => b === expected[i]);
  }, [...odtFile.buffer]));
  await doc.locator(".tm-document-close").click();
  await vymaz(doc);
  const input = doc.locator('input[data-tm-soubor="1"]').last();
  await input.setInputFiles(odtFile);
  await doc.locator('[data-tm-prevod="hotovo"]').last().waitFor({ timeout: 5000 });
  const converted = await bloky(doc);
  check("ODT: v editoru zůstává nadpis a seznam", converted.includes("h1|Čtení z ODT") && converted.includes("ul|První bod") && (await html(doc)).includes("<b>kůň</b>"), JSON.stringify(converted));
  const before = await html(doc);
  await input.setInputFiles({ name: "chyba.fodt", mimeType: "application/xml", buffer: Buffer.from(xml.replace("Žluťoučký", '<text:s text:c="999999999"/>')) });
  await doc.locator('[data-tm-prevod="chyba"]').last().waitFor({ timeout: 5000 });
  check("ODT: nadměrné rozbalování mezer nepřepíše text", (await hlaseni(doc))?.stav === "chyba" && (await html(doc)) === before);
  check("ODT: bez chyb na stránce", phone.errs.length === 0, phone.errs.join(" ; "));
} catch (e) {
  check("běh zkoušky", false, String(e && e.stack || e).split("\n").slice(0, 3).join(" | "));
} finally {
  await browser.close(); srv.close();
}
console.log(R.join("\n"));
console.log("\nSAZEČ · " + (R.length - failed) + " / " + R.length + (failed ? " · SELHALO " + failed : " · v pořádku"));
process.exit(failed ? 1 : 0);
