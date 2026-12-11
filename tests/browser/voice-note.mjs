// HLASOVÁ NAHRÁVKA V PROHLÍŽEČI · každé psací místo, obě aplikace.
//
// Dvě chyby, které tahle sada hlídá:
//
// 1. Nahrávka se uložila, ale aplikace hlásila „Nahrávka čeká na uložení".
//    Kontrola uložení počkala jediný tik a zeptala se úložiště dřív, než React
//    přílohu do zápisu připsal. Pořadí těch dvou úloh prohlížeč nezaručuje:
//    v Chromiu vycházelo, ve WebKitu (iPhone) ne. Proto se tu celý průchod
//    pouští ještě jednou se zpomaleným plánovačem Reactu — na staré kontrole
//    spolehlivě padá.
//
// 2. „Zvuková nahrávka" šla přidat jen z otevřené karty zápisu na telefonu.
//    Dnešní zápis v Deníku, rozepsaná poznámka, psaní na celou stránku,
//    postřehy u pramene ani lišta na počítači ji nenabízely.
//
// 3. Na iPhonu v aplikaci z plochy klepnutí na „Zvuková nahrávka" neudělalo
//    nic. Řádek jediný v liště čekal na událost „click"; ostatní tlačítka
//    jednají puštěním prstu. Poslední průchod proto nahraje a uloží jen
//    událostmi ukazatele, bez jediného „click".
//
// Mikrofon je napodobený (příznaky Chromia), nic se nenahrává doopravdy.
//
//   npm run build && node tests/browser/voice-note.mjs
//   TM_ROLE=client node tests/browser/voice-note.mjs      (klientská aplikace)
import { existsSync } from "node:fs";
import { createServer, state } from "./server.mjs";

let chromium;
try { ({ chromium } = await import("playwright-core")); }
catch { console.log("SKIP · playwright-core není k dispozici"); process.exit(0); }

const EXE = process.env.CHROMIUM_PATH || ["/opt/pw-browsers/chromium", "/opt/pw-browsers/chromium-1194/chrome-linux/chrome"].find((p) => existsSync(p)) || "";
const PORT = Number(process.env.PORT || 8947);
const BASE = "http://localhost:" + PORT;
// Klientská aplikace zasetá data bez otisku vlastníka odloží stranou jako cizí.
const VLASTNIK = (state.me && state.me.owner) || "";

const R = []; let failed = 0;
const check = (n, ok, x = "") => { if (!ok) failed++; R.push((ok ? "PASS " : "FAIL ") + n + (x ? " — " + x : "")); };

const SEED = { modules: ["praxe", "denik", "zapisnik", "prameny"], jImported: true, nbImported: true,
  journal: [{ id: "j1", date: "2026-01-05", title: "Zkouška", text: "První řádek zápisu.", committed: true }],
  notebook: [{ id: "n1", title: "Poznámka A", text: "Text poznámky.", tags: ["Poznámky"], tag: "Poznámky" }],
  content: [{ id: "c1", title: "Kniha zkouška", author: "Autor", type: "Book", status: "Done", text: "Postřeh." }] };

const srv = createServer(); await new Promise((r) => srv.listen(PORT, r));
let browser;
try { browser = await chromium.launch({ executablePath: EXE, args: ["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] }); }
catch (e) { console.log("SKIP · Chromium se nepodařilo spustit: " + e.message); srv.close(); process.exit(0); }

/** Jedna čistá aplikace. `pomalyPlanovac` zpozdí úlohy Reactu za nulový časovač, jak to dělá WebKit. */
async function otevri({ sirka = 390, vyska = 844, pomalyPlanovac = false } = {}) {
  state.doc = null; state.files.clear();
  const telefon = sirka < 700;
  const ctx = await browser.newContext({ viewport: { width: sirka, height: vyska }, hasTouch: telefon, isMobile: telefon, permissions: ["microphone"] });
  const page = await ctx.newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(String(e).split("\n")[0]));
  const nahrano = []; page.on("request", (r) => { if (r.method() === "PUT" && /\/api\/files\/rec/.test(r.url())) nahrano.push(r.url()); });
  await page.addInitScript(({ vlastnik, seed, pomalyPlanovac }) => {
    localStorage.setItem("tm-lang", "cs"); localStorage.setItem("tm-theme", "light"); localStorage.setItem("tmGuideVersion", "999");
    if (vlastnik) localStorage.setItem("tm_owner_v1", vlastnik);
    if (!localStorage.getItem("tanmay_coll_v1")) localStorage.setItem("tanmay_coll_v1", JSON.stringify(seed));
    if (pomalyPlanovac) {
      class PomalyKanal { constructor() { const p1 = { onmessage: null }; this.port1 = p1; this.port2 = { postMessage: (d) => setTimeout(() => p1.onmessage && p1.onmessage({ data: d }), 8) }; } }
      window.MessageChannel = PomalyKanal;
    }
  }, { vlastnik: VLASTNIK, seed: SEED, pomalyPlanovac });
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2200);
  const klepni = (loc) => (telefon ? loc.tap() : loc.click());
  // Tlačítko má přednost před obalem karty: obal klepnutí nepřebírá, jen ho nese.
  const jdi = async (text) => {
    const ok = await page.evaluate((text) => {
      const vidim = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const sedi = (e) => [e.innerText, e.getAttribute("aria-label"), e.getAttribute("title")].some((s) => (s || "").trim() === text) || (e.innerText || "").trim().startsWith(text);
      for (const sel of ["button, a, [role=button]", "[data-pick], div[tabindex]"]) {
        const b = [...document.querySelectorAll(sel)].filter(vidim).find(sedi);
        if (b) { b.click(); return true; }
      }
      return false;
    }, text);
    await page.waitForTimeout(800);
    return ok;
  };
  const prilohy = () => page.evaluate(() => {
    const c = JSON.parse(localStorage.getItem("tanmay_coll_v1") || "{}");
    const out = {};
    for (const kind of ["journal", "notebook", "content"]) for (const e of c[kind] || []) for (const a of e.att || []) if (/^rec/.test(a.id)) out[kind + ":" + e.id] = (out[kind + ":" + e.id] || 0) + (a.r2 || a.idb ? 1 : 0);
    return out;
  });
  /** Klepne do psacího pole, otevře nabídku sponky a vrátí, co nabízí. */
  const nabidka = async (pole) => {
    await pole.scrollIntoViewIfNeeded(); await klepni(pole); await page.waitForTimeout(500);
    if (!telefon) return page.evaluate(() => ({
      soubor: !!document.querySelector('label[aria-label="Soubor v příloze"]'),
      nahravka: !!document.querySelector('button[aria-label="Zvuková nahrávka"]'),
    }));
    const sponka = page.locator('[role=toolbar] button[aria-label^="Přiložit"]');
    if (!(await sponka.count())) return { soubor: false, nahravka: false };
    await sponka.first().tap(); await page.waitForTimeout(400);
    return page.evaluate(() => {
      const radky = [...document.querySelectorAll(".tm-sklo button, .tm-sklo label")].map((b) => (b.innerText || "").trim());
      return { soubor: radky.includes("Soubor v příloze"), nahravka: radky.includes("Zvuková nahrávka") };
    });
  };
  /** Nahraje krátkou nahrávku a vrátí, jak to dopadlo. Kde ji lišta nenabízí, nahrát nejde. */
  const nahraj = async (co) => {
    if (co && !co.nahravka) return { bezi: false, stav: "nahrávka se nenabízí", ceka: false, zachovane: false, prilohy: await prilohy(), nahrano: 0, errs };
    await klepni(telefon ? page.getByText("Zvuková nahrávka", { exact: true }).first() : page.locator('button[aria-label="Zvuková nahrávka"]').first());
    await page.waitForTimeout(1800);
    // přímý dotaz do stránky · lokátor by na zmizelý stav čekal půl minuty
    const stavNahravky = () => page.evaluate(() => { const e = document.querySelector(".tm-recording-status"); return e ? e.innerText || "" : ""; });
    const bezi = await stavNahravky();
    await klepni(page.getByText("Zastavit a vložit").first());
    // uložení smí trvat · čeká se na zmizení stavu, ne na pevný čas
    let stav = "";
    for (let i = 0; i < 60; i++) { await page.waitForTimeout(250); stav = await stavNahravky(); if (!stav || /čeká na uložení/.test(stav)) break; }
    const text = await page.evaluate(() => document.body.innerText || "");
    return { bezi: /Nahrávám hlas/.test(bezi), stav: stav.split("\n")[0], ceka: /Nahrávka čeká na uložení/.test(text), zachovane: /Zachované nahrávky/.test(text), prilohy: await prilohy(), nahrano: nahrano.length, errs };
  };
  return { ctx, page, jdi, klepni, nabidka, nahraj, errs, telefon };
}

const pole = (page, kde = "") => page.locator(kde + '[contenteditable="true"]');

try {
  // ── 1 · otevřený zápis v Deníku: nahrávka se uloží a nic nehlásí čekání ──
  for (const pomalyPlanovac of [false, true]) {
    const jak = pomalyPlanovac ? "pořadí úloh jako ve WebKitu" : "běžné pořadí úloh";
    const a = await otevri({ pomalyPlanovac });
    await a.jdi("Deník"); await a.jdi("Zkouška");
    const p = pole(a.page); const co = await a.nabidka(p.nth((await p.count()) - 1));
    check(`otevřený zápis · sponka nabízí nahrávku (${jak})`, co.nahravka, JSON.stringify(co));
    const v = await a.nahraj(co);
    check(`otevřený zápis · nahrávání běželo (${jak})`, v.bezi);
    check(`otevřený zápis · nahrávka je v zápisu (${jak})`, v.prilohy["journal:j1"] === 1, JSON.stringify(v.prilohy));
    check(`otevřený zápis · soubor odešel na server (${jak})`, v.nahrano >= 1, String(v.nahrano));
    check(`otevřený zápis · žádné „čeká na uložení" (${jak})`, !v.ceka && !v.stav, v.stav);
    check(`otevřený zápis · záchranná kopie po uložení zmizela (${jak})`, !v.zachovane);
    check(`otevřený zápis · bez chyby stránky (${jak})`, v.errs.length === 0, v.errs.join(" | "));
    await a.ctx.close();
  }

  // ── 2 · dnešní zápis v Deníku ──────────────────────────────────────────────
  {
    const a = await otevri({ pomalyPlanovac: true });
    await a.jdi("Deník");
    const co = await a.nabidka(pole(a.page).first());
    check("dnešní zápis · sponka nabízí soubor i nahrávku", co.soubor && co.nahravka, JSON.stringify(co));
    const v = await a.nahraj(co);
    const klice = Object.keys(v.prilohy);
    check("dnešní zápis · nahrávka založila dnešní zápis a je v něm", klice.length === 1 && klice[0].startsWith("journal:") && klice[0] !== "journal:j1", JSON.stringify(v.prilohy));
    check("dnešní zápis · žádné „čeká na uložení\"", !v.ceka && !v.stav, v.stav);
    check("dnešní zápis · bez chyby stránky", v.errs.length === 0, v.errs.join(" | "));
    await a.ctx.close();
  }

  // ── 3 · rozepsaná poznámka v Zápisníku ────────────────────────────────────
  {
    const a = await otevri();
    await a.jdi("Zápisník");
    const co = await a.nabidka(pole(a.page).first());
    check("rozepsaná poznámka · sponka nabízí soubor i nahrávku", co.soubor && co.nahravka, JSON.stringify(co));
    const v = await a.nahraj(co);
    const klice = Object.keys(v.prilohy);
    check("rozepsaná poznámka · nahrávka je v nové poznámce", klice.length === 1 && klice[0].startsWith("notebook:") && klice[0] !== "notebook:n1", JSON.stringify(v.prilohy));
    check("rozepsaná poznámka · žádné „čeká na uložení\"", !v.ceka && !v.stav, v.stav);
    await a.ctx.close();
  }

  // ── 4 · psaní na celou stránku ─────────────────────────────────────────────
  {
    const a = await otevri({ pomalyPlanovac: true });
    await a.jdi("Zápisník"); await a.jdi("Poznámka A"); await a.jdi("Otevřít čtení");
    const co = await a.nabidka(pole(a.page, ".tm-nahled ").first());
    check("celá stránka · sponka nabízí soubor i nahrávku", co.soubor && co.nahravka, JSON.stringify(co));
    const v = await a.nahraj(co);
    check("celá stránka · nahrávka je v poznámce", v.prilohy["notebook:n1"] === 1, JSON.stringify(v.prilohy));
    check("celá stránka · žádné „čeká na uložení\"", !v.ceka && !v.stav, v.stav);
    check("celá stránka · přehrávač je vidět hned na stránce", (await a.page.locator(".tm-nahled audio").count()) === 1);
    check("celá stránka · bez chyby stránky", v.errs.length === 0, v.errs.join(" | "));
    await a.ctx.close();
  }

  // ── 5 · postřehy u pramene ─────────────────────────────────────────────────
  {
    const a = await otevri();
    await a.jdi("Prameny"); await a.jdi("Kniha zkouška");
    const p = pole(a.page); const co = await a.nabidka(p.nth((await p.count()) - 1));
    check("pramen · sponka u postřehů nabízí soubor i nahrávku", co.soubor && co.nahravka, JSON.stringify(co));
    const v = await a.nahraj(co);
    check("pramen · nahrávka je u pramene", v.prilohy["content:c1"] === 1, JSON.stringify(v.prilohy));
    check("pramen · žádné „čeká na uložení\"", !v.ceka && !v.stav, v.stav);
    check("pramen · bez chyby stránky", v.errs.length === 0, v.errs.join(" | "));
    await a.ctx.close();
  }

  // ── 6 · počítač: lišta nad textem ──────────────────────────────────────────
  {
    const a = await otevri({ sirka: 1280, vyska: 860 });
    await a.jdi("Deník"); await a.jdi("Zkouška");
    const p = pole(a.page); const co = await a.nabidka(p.nth((await p.count()) - 1));
    check("počítač · lišta má soubor v příloze i nahrávku", co.soubor && co.nahravka, JSON.stringify(co));
    const v = await a.nahraj(co);
    check("počítač · nahrávka je v zápisu", v.prilohy["journal:j1"] === 1, JSON.stringify(v.prilohy));
    check("počítač · žádné „čeká na uložení\"", !v.ceka && !v.stav, v.stav);
    check("počítač · bez chyby stránky", v.errs.length === 0, v.errs.join(" | "));
    await a.ctx.close();
  }

  // ── 7 · telefon bez události „click": řádek nahrávky i tlačítko zastavení ──
  {
    const a = await otevri({ pomalyPlanovac: true });
    await a.jdi("Deník");
    const co = await a.nabidka(pole(a.page).first());
    // jen ukazatel dolů a nahoru na místě · žádný click, jak to umí iPhone
    const dotek = (hledej) => a.page.evaluate((hledej) => {
      const vidim = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const el = [...document.querySelectorAll("button")].filter(vidim).find((b) => (b.innerText || "").trim() === hledej);
      if (!el) return false;
      const r = el.getBoundingClientRect(); const o = { bubbles: true, cancelable: true, pointerId: 41, pointerType: "touch", isPrimary: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
      el.dispatchEvent(new PointerEvent("pointerdown", o)); el.dispatchEvent(new PointerEvent("pointerup", o));
      return true;
    }, hledej);
    const stavNahravky = () => a.page.evaluate(() => { const e = document.querySelector(".tm-recording-status"); return e ? e.innerText || "" : ""; });
    const klepnuto = co.nahravka && await dotek("Zvuková nahrávka");
    await a.page.waitForTimeout(1800);
    const bezi = await stavNahravky();
    check("bez „click\" · klepnutí na řádek nahrávky spustí nahrávání", !!klepnuto && /Nahrávám hlas/.test(bezi), JSON.stringify({ klepnuto, bezi: bezi.split("\n")[0] }));
    const zastaveno = await dotek("Zastavit a vložit");
    let stav = "";
    for (let i = 0; i < 60; i++) { await a.page.waitForTimeout(250); stav = await stavNahravky(); if (!stav || /čeká na uložení/.test(stav)) break; }
    const klice = Object.keys(await a.page.evaluate(() => {
      const c = JSON.parse(localStorage.getItem("tanmay_coll_v1") || "{}"); const out = {};
      for (const e of c.journal || []) for (const x of e.att || []) if (/^rec/.test(x.id)) out[e.id] = 1;
      return out;
    }));
    check("bez „click\" · tlačítko zastavení nahrávku uloží do zápisu", !!zastaveno && !stav && klice.length === 1, JSON.stringify({ zastaveno, stav: stav.split("\n")[0], klice }));
    check("bez „click\" · bez chyby stránky", a.errs.length === 0, a.errs.join(" | "));
    await a.ctx.close();
  }
} finally {
  await browser.close();
  srv.close();
}

console.log(R.join("\n"));
console.log(failed ? `\n${failed} kontrol selhalo` : `\nvše prošlo · ${R.length} kontrol`);
process.exit(failed ? 1 : 0);
