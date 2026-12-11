// OBRÁZEK V TEXTU · zarovnání doleva, na střed, doprava. Obě aplikace.
//
// Obrázek je v textu řádek !img(ID|ŠÍŘKA). Zarovnání nese stejná značka jako
// u odstavce: {^c}!img(…) je na středu, {^r}!img(…) vpravo, bez značky vlevo.
// Čtecí vykreslení ji umělo odjakživa — editor ne: obrázek kreslil vždy vlevo
// a značku při dalším uložení zahodil. Lišta obrázku (dlouhý stisk, pravé
// tlačítko) teď má tři tlačítka a editor zarovnání drží.
//
//   npm run build && node tests/browser/image-align.mjs
//   TM_ROLE=client node tests/browser/image-align.mjs      (klientská aplikace)
import { existsSync } from "node:fs";
import { createServer, state } from "./server.mjs";

let chromium;
try { ({ chromium } = await import("playwright-core")); }
catch { console.log("SKIP · playwright-core není k dispozici"); process.exit(0); }

const EXE = process.env.CHROMIUM_PATH || ["/opt/pw-browsers/chromium", "/opt/pw-browsers/chromium-1194/chrome-linux/chrome"].find((p) => existsSync(p)) || "";
const PORT = Number(process.env.PORT || 8949);
const BASE = "http://localhost:" + PORT;
const VLASTNIK = (state.me && state.me.owner) || "";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

const R = []; let failed = 0;
const check = (n, ok, x = "") => { if (!ok) failed++; R.push((ok ? "PASS " : "FAIL ") + n + (x ? " — " + x : "")); };

const SEED = { modules: ["praxe", "denik", "zapisnik", "prameny"], jImported: true, nbImported: true,
  journal: [],
  notebook: [{ id: "n1", title: "Poznámka s obrázkem", text: "Nad obrázkem.\n!img(testobr|180)\nPod obrázkem.", tags: ["Poznámky"], tag: "Poznámky" }],
  content: [] };

const srv = createServer(); await new Promise((r) => srv.listen(PORT, r));
let browser;
try { browser = await chromium.launch({ executablePath: EXE, args: ["--no-sandbox"] }); }
catch (e) { console.log("SKIP · Chromium se nepodařilo spustit: " + e.message); srv.close(); process.exit(0); }

async function otevri({ sirka = 390, vyska = 844, novy = true } = {}, ctx0) {
  const telefon = sirka < 700;
  if (novy) { state.doc = null; state.files.clear(); }
  state.files.set("testobr", { b: PNG, t: "image/png" });
  const ctx = ctx0 || await browser.newContext({ viewport: { width: sirka, height: vyska }, hasTouch: telefon, isMobile: telefon });
  const page = await ctx.newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(String(e).split("\n")[0]));
  await page.addInitScript(({ vlastnik, seed }) => {
    localStorage.setItem("tm-lang", "cs"); localStorage.setItem("tm-theme", "light"); localStorage.setItem("tmGuideVersion", "999");
    if (vlastnik) localStorage.setItem("tm_owner_v1", vlastnik);
    if (!localStorage.getItem("tanmay_coll_v1")) localStorage.setItem("tanmay_coll_v1", JSON.stringify(seed));
  }, { vlastnik: VLASTNIK, seed: SEED });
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
  const text = () => page.evaluate(() => { const c = JSON.parse(localStorage.getItem("tanmay_coll_v1") || "{}"); return ((c.notebook || []).find((e) => e.id === "n1") || {}).text || ""; });
  /** Kde obrázek v editoru stojí: mezery k okrajům psací plochy a stisknuté tlačítko. */
  const mira = () => page.evaluate(() => {
    const fig = [...document.querySelectorAll('.tm-rich[contenteditable="true"] figure.tm-fig[data-img]')].find((f) => f.getBoundingClientRect().width > 0);
    if (!fig) return null;
    const ed = fig.closest(".tm-rich"); const cs = getComputedStyle(ed);
    const e = ed.getBoundingClientRect(), f = fig.getBoundingClientRect();
    const vlevo = Math.round(f.left - e.left - parseFloat(cs.paddingLeft)), vpravo = Math.round(e.right - parseFloat(cs.paddingRight) - f.right);
    const stisk = [...fig.querySelectorAll('.tm-fig-tools button[aria-pressed="true"]')].map((b) => b.getAttribute("data-act"));
    const tlacitka = [...fig.querySelectorAll(".tm-fig-tools button")].map((b) => b.getAttribute("data-act"));
    return { vlevo, vpravo, sirka: Math.round(f.width), stisk, tlacitka, otevrena: fig.getAttribute("data-tools-open") === "true" };
  });
  /** Otevře lištu obrázku (stejná cesta jako pravé tlačítko nebo dlouhý stisk) a klepne na akci. */
  const akce = async (act) => {
    await page.evaluate(() => {
      const fig = [...document.querySelectorAll('.tm-rich[contenteditable="true"] figure.tm-fig[data-img]')].find((f) => f.getBoundingClientRect().width > 0);
      const r = fig.getBoundingClientRect();
      fig.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
    });
    await page.waitForTimeout(250);
    const b = page.locator('.tm-rich[contenteditable="true"] figure.tm-fig[data-img] .tm-fig-tools button[data-act="' + act + '"]').first();
    if (telefon) await b.tap(); else await b.click();
    await page.waitForTimeout(900);
  };
  return { ctx, page, jdi, text, mira, akce, errs, telefon };
}

try {
  for (const [jmeno, rozmer] of [["telefon", { sirka: 390, vyska: 844 }], ["počítač", { sirka: 1280, vyska: 900 }]]) {
    const a = await otevri(rozmer);
    await a.jdi("Zápisník"); await a.jdi("Poznámka s obrázkem");
    if (!(await a.mira())) { await a.page.locator('[contenteditable="true"]').first().click().catch(() => {}); await a.page.waitForTimeout(400); }
    let m = await a.mira();
    check(`${jmeno} · obrázek je v editoru a stojí vlevo`, !!m && m.vlevo <= 2 && m.vpravo > 40, JSON.stringify(m));
    check(`${jmeno} · lišta obrázku má doleva, na střed a doprava`, !!m && ["left", "center", "right"].every((k) => m.tlacitka.includes(k)), JSON.stringify(m && m.tlacitka));
    check(`${jmeno} · výchozí stav říká „doleva"`, !!m && m.stisk.join() === "left", JSON.stringify(m && m.stisk));

    await a.akce("center");
    m = await a.mira();
    check(`${jmeno} · na střed: obrázek má po stranách stejně místa`, !!m && Math.abs(m.vlevo - m.vpravo) <= 2 && m.vlevo > 20, JSON.stringify(m));
    check(`${jmeno} · na střed: tlačítko je stisknuté`, !!m && m.stisk.join() === "center", JSON.stringify(m && m.stisk));
    let t = await a.text();
    check(`${jmeno} · na střed: text nese značku {^c}`, t.split("\n").includes("{^c}!img(testobr|180)"), JSON.stringify(t));
    check(`${jmeno} · na střed: okolní řádky zůstaly`, t.split("\n")[0] === "Nad obrázkem." && t.includes("Pod obrázkem.") && !/\{\^c\}(Nad|Pod)/.test(t), JSON.stringify(t));

    await a.akce("right");
    m = await a.mira(); t = await a.text();
    check(`${jmeno} · doprava: obrázek stojí u pravého okraje`, !!m && m.vpravo <= 2 && m.vlevo > 40, JSON.stringify(m));
    check(`${jmeno} · doprava: text nese značku {^r}`, t.split("\n").includes("{^r}!img(testobr|180)"), JSON.stringify(t));

    // šířka se zarovnáním nehádá · větší obrázek zůstane vpravo
    await a.akce("plus");
    m = await a.mira(); t = await a.text();
    check(`${jmeno} · zvětšení drží zarovnání`, !!m && m.sirka === 240 && m.vpravo <= 2 && t.split("\n").includes("{^r}!img(testobr|240)"), JSON.stringify({ m, t }));

    await a.akce("left");
    m = await a.mira(); t = await a.text();
    check(`${jmeno} · doleva: obrázek je zpět vlevo a značka zmizela`, !!m && m.vlevo <= 2 && t.split("\n").includes("!img(testobr|240)"), JSON.stringify({ m, t }));

    // dotyk bez události „click" · v aplikaci na ploše iPhonu se click umí ztratit
    if (a.telefon) {
      await a.page.evaluate(() => {
        const fig = [...document.querySelectorAll('.tm-rich[contenteditable="true"] figure.tm-fig[data-img]')].find((f) => f.getBoundingClientRect().width > 0);
        const r = fig.getBoundingClientRect();
        fig.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
      });
      await a.page.waitForTimeout(250);
      await a.page.evaluate(() => {
        const el = document.querySelector('.tm-rich[contenteditable="true"] figure.tm-fig[data-img] .tm-fig-tools button[data-act="right"]');
        const r = el.getBoundingClientRect(); const o = { bubbles: true, cancelable: true, pointerId: 43, pointerType: "touch", isPrimary: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
        el.dispatchEvent(new PointerEvent("pointerdown", o)); el.dispatchEvent(new PointerEvent("pointerup", o));
      });
      await a.page.waitForTimeout(900);
      m = await a.mira(); t = await a.text();
      check(`${jmeno} · klepnutí bez „click" obrázek zarovná`, !!m && m.vpravo <= 2 && t.split("\n").includes("{^r}!img(testobr|240)"), JSON.stringify({ m, t }));
    }

    // zarovnání přežije nové načtení aplikace · editor ho dřív při otevření zahodil
    await a.akce("center");
    await a.page.close();
    const b = await otevri({ ...rozmer, novy: false }, a.ctx);
    await b.jdi("Zápisník"); await b.jdi("Poznámka s obrázkem");
    if (!(await b.mira())) { await b.page.locator('[contenteditable="true"]').first().click().catch(() => {}); await b.page.waitForTimeout(400); }
    m = await b.mira();
    check(`${jmeno} · po novém načtení je obrázek v editoru dál na středu`, !!m && Math.abs(m.vlevo - m.vpravo) <= 2 && m.vlevo > 20 && m.stisk.join() === "center", JSON.stringify(m));
    // psaní vedle obrázku značku nezahodí
    await b.page.evaluate(() => {
      const ed = [...document.querySelectorAll('.tm-rich[contenteditable="true"]')].find((e) => e.querySelector("figure.tm-fig[data-img]"));
      const posledni = ed.lastElementChild; const r = document.createRange(); r.selectNodeContents(posledni); r.collapse(false);
      ed.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    });
    await b.page.keyboard.type(" Dopsáno.");
    await b.page.waitForTimeout(900);
    t = await b.text();
    check(`${jmeno} · psaní vedle obrázku zarovnání nezahodí`, t.split("\n").includes("{^c}!img(testobr|240)") && /Dopsáno\./.test(t), JSON.stringify(t));
    check(`${jmeno} · bez chyby stránky`, a.errs.length === 0 && b.errs.length === 0, a.errs.concat(b.errs).join(" | "));
    await a.ctx.close();
  }
} finally {
  await browser.close();
  srv.close();
}

console.log(R.join("\n"));
console.log(failed ? `\n${failed} kontrol selhalo` : `\nvše prošlo · ${R.length} kontrol`);
process.exit(failed ? 1 : 0);
