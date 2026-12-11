// POZNÁMKA NA CELOU STRÁNKU · psaní a čtení přes celý displej telefonu.
//
// Co tahle sada hlídá:
//
// 1. Text končil 64 px + bezpečná zóna nad spodní hranou (na iPhonu 98 px).
//    V tom pruhu se nedalo číst ani začít rolovat prstem — a palec roluje
//    právě odtamtud. Plynulý text teď sahá až k hraně a roluje celá plocha.
// 2. Při psaní list sám odjížděl. Kurzor se hlídá, aby neskončil pod lištou;
//    WebKit ale sbalenému rozsahu často nedá žádný obdélník a hlídač pak bral
//    spodek celého odstavce. U dlouhého odstavce list odjel o jeho výšku
//    a řádek s kurzorem zmizel nahoře. Tady se WebKit napodobí a měří se,
//    že řádek s kurzorem zůstane na displeji.
// 3. Číslo položky „10." se rozpadlo na dva řádky.
// 4. Dokud prst leží na displeji, hlídač kurzoru do rolování nesahá. Konec
//    doteku se ale může ztratit (tlačítko pod prstem zmizí). Hlídání se pak
//    musí samo vrátit, jinak by kurzor zůstal schovaný za lištou.
//
// Klávesnice se napodobuje zmenšením `visualViewport` (Chromium ji nemá),
// bezpečná zóna přes vývojářský protokol, kde to prohlížeč umí.
//
//   npm run build && node tests/browser/note-fullpage.mjs
//   TM_ROLE=client node tests/browser/note-fullpage.mjs   (klientská aplikace)
import { existsSync } from "node:fs";
import { createServer, state } from "./server.mjs";

let chromium;
try { ({ chromium } = await import("playwright-core")); }
catch { console.log("SKIP · playwright-core není k dispozici"); process.exit(0); }

const EXE = process.env.CHROMIUM_PATH || ["/opt/pw-browsers/chromium", "/opt/pw-browsers/chromium-1194/chrome-linux/chrome"].find((p) => existsSync(p)) || "";
const PORT = Number(process.env.PORT || 8949);
const BASE = "http://localhost:" + PORT;
const VLASTNIK = (state.me && state.me.owner) || "";

const R = []; let failed = 0;
const check = (n, ok, x = "") => { if (!ok) failed++; R.push((ok ? "PASS " : "FAIL ") + n + (x ? " — " + x : "")); };

const VETA = "Dnes jsem šel lesem a díval se, jak se světlo láme mezi kmeny. ";
const SEZNAM = Array.from({ length: 24 }, (_, i) => (i + 1) + ". " + VETA.repeat(2)).join("\n");
const SEED = { modules: ["praxe", "denik", "zapisnik", "prameny"], jImported: true, nbImported: true, journal: [],
  notebook: [
    { id: "n1", title: "Dlouhá poznámka", text: "## Oddíl\n\n" + SEZNAM, tags: ["Poznámky"], tag: "Poznámky" },
    { id: "n2", title: "Jeden odstavec", text: "Úvod.\n\n" + VETA.repeat(70) + "\n\nKonec.", tags: ["Poznámky"], tag: "Poznámky" },
    { id: "n3", title: "Po stránkách", text: SEZNAM, rezim: "stranky", tags: ["Poznámky"], tag: "Poznámky" },
  ], content: [] };
const VYSKA = 844, KLAVESNICE = 336;

const srv = createServer(); await new Promise((r) => srv.listen(PORT, r));
let browser;
try { browser = await chromium.launch({ executablePath: EXE, args: ["--no-sandbox"] }); }
catch (e) { console.log("SKIP · Chromium se nepodařilo spustit: " + e.message); srv.close(); process.exit(0); }

async function otevri({ webkitKurzor = false } = {}) {
  state.doc = null; state.files.clear();
  const ctx = await browser.newContext({ viewport: { width: 390, height: VYSKA }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(String(e).split("\n")[0]));
  const cdp = await ctx.newCDPSession(page);
  try { await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 59, bottom: 34, left: 0, right: 0 } }); } catch { /* starší Chromium · měří se s nulovou zónou */ }
  await page.addInitScript(({ vlastnik, seed, webkitKurzor }) => {
    localStorage.setItem("tm-lang", "cs"); localStorage.setItem("tm-theme", "light"); localStorage.setItem("tmGuideVersion", "999");
    if (vlastnik) localStorage.setItem("tm_owner_v1", vlastnik);
    if (!localStorage.getItem("tanmay_coll_v1")) localStorage.setItem("tanmay_coll_v1", JSON.stringify(seed));
    // napodobená klávesnice · iOS při ní zmenší jen viditelný výřez
    const vv = window.visualViewport; let kh = 0;
    if (vv) {
      Object.defineProperty(vv, "height", { get: () => window.innerHeight - kh, configurable: true });
      window.__klavesnice = (h) => { kh = h; vv.dispatchEvent(new Event("resize")); };
    }
    if (webkitKurzor) {
      // WebKit: sbalený rozsah nemá obdélníky a jeho obrys je nulový
      const obrys = Range.prototype.getBoundingClientRect, obdelniky = Range.prototype.getClientRects;
      window.__obrys = obrys;
      Range.prototype.getBoundingClientRect = function () { return this.collapsed ? new DOMRect(0, 0, 0, 0) : obrys.call(this); };
      Range.prototype.getClientRects = function () { return this.collapsed ? [] : obdelniky.call(this); };
    }
  }, { vlastnik: VLASTNIK, seed: SEED, webkitKurzor });
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2200);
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
  const tah = async (x, y1, y2) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y1 }] });
    for (let i = 1; i <= 12; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y1 + ((y2 - y1) * i) / 12 }] }); await page.waitForTimeout(16); }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(700);
  };
  const mira = () => page.evaluate(() => {
    const q = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; };
    const telo = document.querySelector(".tm-nahled-telo");
    const sonda = document.createElement("div"); sonda.style.cssText = "position:fixed;bottom:0;height:env(safe-area-inset-bottom);width:1px"; document.body.appendChild(sonda);
    const zona = Math.round(sonda.getBoundingClientRect().height); sonda.remove();
    return { vyska: window.innerHeight, zona, nahled: q(".tm-nahled"), telo: q(".tm-nahled-telo"), lista: q("[role=toolbar]"), rada: q(".tm-nahled-rada"),
      roluje: telo ? Math.round(telo.scrollTop) : null, max: telo ? telo.scrollHeight - telo.clientHeight : null };
  });
  return { ctx, page, jdi, tah, mira, errs };
}

try {
  // ── 1 · psaní na celou stránku: text sahá k hraně a roluje celá plocha ───
  {
    const a = await otevri();
    await a.jdi("Zápisník"); await a.jdi("Dlouhá poznámka"); await a.jdi("Otevřít čtení");
    let m = await a.mira();
    check("psaní · stránka se otevřela přes celý displej", !!m.nahled && m.nahled.top === 0 && m.nahled.bottom === m.vyska, JSON.stringify(m.nahled));
    check("psaní · text sahá až ke spodní hraně displeje", !!m.telo && m.telo.bottom === m.vyska, JSON.stringify(m.telo));
    check("psaní · je co rolovat", m.max > 500, String(m.max));
    // tah začíná 20 px nad hranou · dřív mrtvý pruh
    await a.tah(195, m.vyska - 20, m.vyska - 360);
    m = await a.mira();
    check("psaní · tah od spodní hrany roluje textem", m.roluje > 150, String(m.roluje));
    // dvouciferné číslo položky drží na jednom řádku
    const znacky = await a.page.evaluate(() => {
      const vse = [...document.querySelectorAll(".tm-nahled .tm-rich .tm-mk")];
      const vyska = (re) => { const e = vse.find((x) => re.test(x.textContent || "")); return e ? Math.round(e.getBoundingClientRect().height) : 0; };
      return { jedna: vyska(/^1\.$/), deset: vyska(/^10\.$/), dvacet: vyska(/^20\.$/) };
    });
    check("psaní · číslo „10.\" se neláme na dva řádky", znacky.jedna > 0 && znacky.deset === znacky.jedna && znacky.dvacet === znacky.jedna, JSON.stringify(znacky));

    // ── 2 · čtení plynule: rada stojí za textem, poslední řádek jde dorolovat nad zónu ──
    await a.jdi("Číst");
    m = await a.mira();
    check("čtení · text sahá až ke spodní hraně displeje", !!m.telo && m.telo.bottom === m.vyska, JSON.stringify(m.telo));
    await a.page.evaluate(() => { const e = document.querySelector(".tm-nahled-telo"); e.scrollTop = e.scrollHeight; });
    await a.page.waitForTimeout(400);
    m = await a.mira();
    check("čtení · rada „Psát\" stojí za textem, ne v pevném pruhu", !!m.rada && m.rada.bottom <= m.vyska - m.zona, JSON.stringify({ rada: m.rada, zona: m.zona }));
    check("čtení · bez chyby stránky", a.errs.length === 0, a.errs.join(" | "));
    await a.ctx.close();
  }

  // ── 3 · klávesnice: text sahá ke klávesnici, lišta sedí nad ní ─────────────
  {
    const a = await otevri();
    await a.jdi("Zápisník"); await a.jdi("Dlouhá poznámka"); await a.jdi("Otevřít čtení");
    await a.page.locator('.tm-nahled [contenteditable="true"]').first().tap({ position: { x: 120, y: 90 } });
    await a.page.waitForTimeout(300);
    await a.page.evaluate((h) => window.__klavesnice(h), KLAVESNICE);
    await a.page.waitForTimeout(900);
    const m = await a.mira();
    const viditelne = VYSKA - KLAVESNICE;
    check("klávesnice · stránka se smrskla na viditelnou část", !!m.nahled && m.nahled.bottom === viditelne, JSON.stringify(m.nahled));
    check("klávesnice · text sahá až ke klávesnici", !!m.telo && m.telo.bottom === viditelne, JSON.stringify(m.telo));
    check("klávesnice · lišta sedí těsně nad klávesnicí", !!m.lista && m.lista.bottom <= viditelne && m.lista.bottom >= viditelne - 8, JSON.stringify(m.lista));
    check("klávesnice · bez chyby stránky", a.errs.length === 0, a.errs.join(" | "));
    await a.ctx.close();
  }

  // ── 4 · stránky: pevná výška sloupce a pod ní číslo stránky ────────────────
  {
    const a = await otevri();
    await a.jdi("Zápisník"); await a.jdi("Po stránkách"); await a.jdi("Otevřít čtení"); await a.jdi("Číst");
    const m = await a.mira();
    const cislo = await a.page.evaluate(() => /\d+\s*\/\s*\d+/.test(document.querySelector(".tm-nahled")?.innerText || ""));
    check("stránky · sloupec končí 44 px nad bezpečnou zónou", !!m.telo && m.telo.bottom === m.vyska - m.zona - 44, JSON.stringify({ telo: m.telo, zona: m.zona }));
    check("stránky · číslo stránky je vidět", cislo);
    check("stránky · bez chyby stránky", a.errs.length === 0, a.errs.join(" | "));
    await a.ctx.close();
  }

  // ── 5 · psaní do dlouhého odstavce: list neodjede (list i celá stránka) ────
  for (const kde of ["list", "celá stránka"]) {
    const a = await otevri({ webkitKurzor: true });
    await a.jdi("Zápisník"); await a.jdi("Jeden odstavec");
    if (kde === "celá stránka") await a.jdi("Otevřít čtení");
    const koren = kde === "celá stránka" ? ".tm-nahled " : ".tm-cs ";
    const odstavec = a.page.locator(koren + '[contenteditable="true"] > div').nth(2);
    const box = await odstavec.boundingBox();
    await a.page.touchscreen.tap(box.x + 60, box.y + 36);
    await a.page.waitForTimeout(300);
    await a.page.evaluate((h) => window.__klavesnice(h), KLAVESNICE);
    await a.page.waitForTimeout(900);
    for (const znak of "abc") { await a.page.keyboard.type(znak); await a.page.waitForTimeout(400); }
    await a.page.waitForTimeout(900);
    const kurzor = await a.page.evaluate(() => {
      const s = getSelection(); const n = s.focusNode;
      if (!n || n.nodeType !== 3) return null;
      const r = document.createRange(); const o = Math.min(s.focusOffset, n.length - 1);
      r.setStart(n, o); r.setEnd(n, o + 1);
      return Math.round(window.__obrys.call(r).top);
    });
    check(`dlouhý odstavec · řádek s kurzorem zůstal na displeji (${kde})`, kurzor !== null && kurzor > 60 && kurzor < VYSKA - KLAVESNICE - 60, String(kurzor));
    check(`dlouhý odstavec · bez chyby stránky (${kde})`, a.errs.length === 0, a.errs.join(" | "));
    await a.ctx.close();
  }

  // ── 6 · ztracené zvednutí prstu hlídání kurzoru nevypne ───────────────────
  {
    const a = await otevri();
    await a.jdi("Zápisník"); await a.jdi("Jeden odstavec");
    const odstavec = a.page.locator('.tm-cs [contenteditable="true"] > div').nth(2);
    const box = await odstavec.boundingBox();
    await a.page.touchscreen.tap(box.x + 60, box.y + 36);
    await a.page.waitForTimeout(300);
    await a.page.evaluate((h) => window.__klavesnice(h), KLAVESNICE);
    await a.page.waitForTimeout(900);
    const strop = VYSKA - KLAVESNICE - 52 - 22;   // spodek čitelné plochy nad lištou · lišta má 52 px
    const dnoKurzoru = () => a.page.evaluate(() => {
      const s = getSelection(); const n = s.focusNode;
      if (!n || n.nodeType !== 3 || !n.length) return null;
      const r = document.createRange(); const o = Math.max(0, Math.min(s.focusOffset, n.length - 1));
      r.setStart(n, o); r.setEnd(n, o + 1);
      return Math.round(r.getBoundingClientRect().bottom);
    });
    // začátek doteku, po kterém konec nikdy nepřijde
    await a.page.evaluate(() => {
      const t = new Touch({ identifier: 77, target: document.body, clientX: 20, clientY: 120 });
      document.body.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, cancelable: true, touches: [t], targetTouches: [t], changedTouches: [t] }));
    });
    // kurzor doprostřed dlouhého odstavce a jeho řádek za lištu (40 px pod čitelnou plochu)
    const pripraveno = await a.page.evaluate((strop) => {
      const koren = document.querySelector('.tm-cs [contenteditable="true"]');
      const w = document.createTreeWalker(koren, NodeFilter.SHOW_TEXT); let n, text = null;
      while ((n = w.nextNode())) if (!text || n.length > text.length) text = n;
      if (!text) return false;
      const o = Math.floor(text.length / 2);
      getSelection().collapse(text, o);
      const r = document.createRange(); r.setStart(text, o); r.setEnd(text, o + 1);
      let el = text.parentElement;
      for (; el && el !== document.body; el = el.parentElement) {
        const oy = getComputedStyle(el).overflowY;
        if ((oy === "auto" || oy === "scroll") && el.scrollHeight > el.clientHeight + 1) break;
      }
      if (!el || el === document.body) return false;
      el.scrollTop += r.getBoundingClientRect().bottom - (strop + 40);
      return true;
    }, strop);
    await a.page.keyboard.type("a");
    await a.page.waitForTimeout(700);
    const hned = await dnoKurzoru();
    check("ztracený dotek · dokud prst leží na displeji, hlídač do rolování nesahá", pripraveno && hned !== null && hned > strop + 8 && hned <= VYSKA - KLAVESNICE, JSON.stringify({ hned, strop }));
    await a.page.waitForTimeout(2600);
    await a.page.keyboard.type("b");
    await a.page.waitForTimeout(900);
    const potom = await dnoKurzoru();
    check("ztracený dotek · hlídání se samo vrátí a kurzor vyjede nad lištu", potom !== null && potom > 60 && potom <= strop + 2, JSON.stringify({ potom, strop }));
    check("ztracený dotek · bez chyby stránky", a.errs.length === 0, a.errs.join(" | "));
    await a.ctx.close();
  }
} finally {
  await browser.close();
  srv.close();
}

console.log(R.join("\n"));
console.log(failed ? `\n${failed} kontrol selhalo` : `\nvše prošlo · ${R.length} kontrol`);
process.exit(failed ? 1 : 0);
