// STEJNÝ DŮM · klientská aplikace proti osobní, v prohlížeči.
//
// Tokeny se dají porovnat ve zdroji, ale to nic neříká o tom, co se opravdu
// vykreslí. Tahle zkouška spustí obě sestavení vedle sebe a ptá se prohlížeče:
// jaké je pole, jaké je písmo, jak vysoké je tlačítko, přetéká stránka.
//
//   npm run build && node tests/browser/client-parity.mjs
//
// Osobní aplikaci hledá vedle: ../tanmay-web/dist. Když tam není, ta část
// zkoušky se přeskočí a řekne to — nelže o tom, co neproběhlo.
//
// Přepsáno 2026-12-08. Sada měla dvě vady, které se navzájem kryly:
//   · Očekávání byla opsaná z dávného stavu (Signature Night, Prameny v mapě
//     od začátku). Teď se berou z rejstříku vzhledů a z rolí, tedy z téhož
//     zdroje jako aplikace. Když se rozhodnutí změní tam, zkouška jde s ním.
//   · Neseděla značka vlastníka zařízení, takže aplikace místní data odložila
//     a ukázala uvítání. Sada pak měřila uvítací okno, ne dům. Proto první
//     kontrola každého otevření: dům je vidět a nic ho nekryje.
import { createServer, state, ZKUSEBNI_VLASTNIK } from "./server.mjs";
import { existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { APPEARANCE_PRESET_IDS, DEFAULT_PRESET, appearancePreset, documentThemeAttrs, migrateLegacyAppearance, pwaThemeColor } from "../../src/shared/ui/themeRegistry.js";
import { CLIENT_ALWAYS, CLIENT_HIDDEN, CLIENT_NEVER, CLIENT_OPTIONAL } from "../../src/shared/product/roles.js";

let chromium;
try { ({ chromium } = await import("playwright-core")); }
catch { console.log("SKIP · playwright-core není k dispozici"); process.exit(0); }

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const MAIN_DIST = resolve(ROOT, "../tanmay-web/dist");
const EXE = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const PORT = Number(process.env.PORT || 8895);
const MAIN_PORT = PORT + 1;
const BASE = "http://localhost:" + PORT;
const MAIN_BASE = "http://localhost:" + MAIN_PORT;

const R = []; let failed = 0, skipped = 0;
const check = (n, ok, x = "") => { if (!ok) failed++; R.push((ok ? "PASS " : "FAIL ") + n + (x ? " — " + x : "")); };
const skip = (n, why) => { skipped++; R.push("SKIP " + n + " — " + why); };

// ---- co říká rejstřík · z čeho se počítá, co má být na obrazovce --------------
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; };
const pole = (id) => rgb(appearancePreset(id).palette.background);
// Jména místností, jak je člověk čte v mapě domu. Klíče drží role; kdyby
// přibyla místnost, kterou sada nezná, řekne to první kontrola mapy.
const JMENO = { praxe: "Praxe", trenink: "Trénink", terminy: "Termíny", kompas: "Kompas", prameny: "Prameny", denik: "Deník", zapisnik: "Zápisník",
  spolu: "Spolu", hospodareni: "Hospodaření", socsite: "Tvorba obsahu", klienti: "Klienti", asistent: "Asistent", memento: "Memento", mandala: "Mandala" };

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon",
  ".webp": "image/webp", ".jpg": "image/jpeg" };

/** Holý statický server pro osobní sestavení · žádné API, jen soubory. */
function staticServer(root) {
  return http.createServer(async (req, res) => {
    const u = new URL(req.url, "http://x");
    if (u.pathname.startsWith("/api/")) { res.writeHead(200, { "Content-Type": "application/json" }); return res.end("{}"); }
    let p = join(root, u.pathname === "/" ? "index.html" : u.pathname.slice(1));
    try {
      const buf = await readFile(p);
      res.writeHead(200, { "Content-Type": MIME[extname(p)] || "application/octet-stream" });
      res.end(buf);
    } catch {
      try {
        const buf = await readFile(join(root, "index.html"));
        res.writeHead(200, { "Content-Type": "text/html" }); res.end(buf);
      } catch { res.writeHead(404); res.end(); }
    }
  });
}

const srv = createServer(); await new Promise((r) => srv.listen(PORT, r));
const hasMain = existsSync(MAIN_DIST);
let msrv = null;
if (hasMain) { msrv = staticServer(MAIN_DIST); await new Promise((r) => msrv.listen(MAIN_PORT, r)); }

let browser;
try { browser = await chromium.launch({ executablePath: EXE, args: ["--no-sandbox"] }); }
catch (e) { console.log("SKIP · Chromium se nepodařilo spustit: " + e.message); srv.close(); if (msrv) msrv.close(); process.exit(0); }

/** Co prohlížeč doopravdy vykreslil. Ne co je napsané ve zdroji. */
const tokensOf = (page) => page.evaluate(() => {
  const html = document.documentElement, css = getComputedStyle(html);
  const root = document.querySelector(".tm-page") || document.body;
  const rez = (v) => v.split(",")[0].replace(/['"]/g, "").trim();
  const role = (n) => css.getPropertyValue(n).trim();
  // Tři role písma domu a dvě odvozené. Tělo samo font nenese, nesou ho prvky.
  const roles = { body: role("--tm-font-body"), display: role("--tm-font-display"), tag: role("--tm-font-tag"), logo: role("--tm-font-logo"), reading: role("--tm-font-reading") };
  const dovolene = Object.values(roles).filter(Boolean).map(rez);
  const used = new Set(), cizi = [];
  for (const e of document.querySelectorAll("body *")) {
    if (["STYLE", "SCRIPT", "NOSCRIPT", "TITLE"].includes(e.tagName)) continue;
    // Jen prvky, které samy nesou slovo. Značka nebo ikona řez domu nepotřebuje.
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
    if (!/\p{L}{2,}/u.test(own)) continue;
    const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
    const cs = getComputedStyle(e); if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) continue;
    const f = rez(cs.fontFamily); used.add(f);
    if (!dovolene.includes(f)) cizi.push(f + " · „" + own.slice(0, 28) + "“");
  }
  return {
    appearance: html.getAttribute("data-appearance"), mode: html.getAttribute("data-color-mode"), grammar: html.getAttribute("data-frame-grammar"),
    bg: getComputedStyle(document.body).backgroundColor, color: getComputedStyle(root).color,
    roles, used: [...used], cizi: cizi.slice(0, 5),
    meta: (document.querySelector('meta[name="theme-color"]') || {}).content || "",
    // Okno nebo průvodce přes dům: pak by se měřilo něco jiného než dům.
    kryje: [...document.querySelectorAll('[role="dialog"], [aria-modal="true"], .tm-app-guide-panel')].map((d) => d.getAttribute("aria-label") || (d.innerText || "").trim().slice(0, 30)),
    mapa: !!document.querySelector(".tm-sidebar, .tm-tabbar"),
  };
});

/**
 * Otevře aplikaci jako člověk, který už ji používá.
 * Klientská strana začíná pokaždé s prázdným účtem na serveru a se značkou
 * vlastníka zařízení: bez ní aplikace místní data odloží stranou.
 */
async function openApp(base, { w = 1280, h = 900, lang = "cs", theme = null, modules = [], scheme = null } = {}) {
  const klient = base === BASE;
  if (klient) state.doc = null;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(scheme ? { colorScheme: scheme } : {}) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errs = []; page.on("pageerror", (e) => errs.push(String(e).split("\n")[0]));
  const commands = modules.filter(key => ['hospodareni','spolu','socsite'].includes(key))
    .map(module => ({module, revision:'coach-' + module, enabled:true, applied:true}));
  if (klient) await page.route('**/api/modules', route => route.fulfill({ json:{ ok:true, commands } }));
  await page.addInitScript(([lg, th, owner, sd]) => {
    localStorage.setItem("tm-lang", lg);
    if (th) localStorage.setItem("tm-theme", th);
    localStorage.setItem("tmGuideVersion", "999");   // průvodce prvním spuštěním má vlastní sadu
    if (owner) {
      localStorage.setItem("tm_owner_v1", owner);
      if (!localStorage.getItem("tanmay_coll_v1")) { localStorage.setItem("tanmay_coll_v1", sd); localStorage.setItem("tanmay_edits_v1", "{}"); }
    }
  }, [lang, theme, klient ? ZKUSEBNI_VLASTNIK : "", JSON.stringify({ modules,
    moduleCommandRevisions:Object.fromEntries(commands.map(c => [c.module,c.revision])) })]);
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1400);
  return { ctx, page, errs };
}
const jeDum = (n, t) => check(n + " · dům je vidět a nic ho nekryje", t.mapa && t.kryje.length === 0, t.kryje.join(" | ") || (t.mapa ? "" : "chybí mapa domu"));
const bocniPanel = (page) => page.evaluate(() => (document.querySelector(".tm-sidebar") || document.body).innerText);
const vMape = (txt, key) => txt.split("\n").map((x) => x.trim()).includes(JMENO[key]);

try {
  // --------------------------------------------------------------
  // 1 · POLE A PÍSMO · týž dům, ať člověk přichází s jakoukoli starou volbou
  // --------------------------------------------------------------
  // Zkouška podstrkuje nejstarší klíč `tm-theme`. Co z něj má vzejít, říká
  // rejstřík: světlo vede na Signature Day, tma na výchozí vzhled, protože
  // Signature Night mezi osmi vzhledy už není.
  for (const theme of ["light", "dark"]) {
    const preset = migrateLegacyAppearance(null, theme).preset;
    const c = await openApp(BASE, { theme });
    const kt = await tokensOf(c.page);
    jeDum(theme, kt);
    check(`${theme} · starý klíč tm-theme vede na vzhled ${preset}`, kt.appearance === preset, String(kt.appearance));
    check(`${theme} · pole klienta je pole tohoto vzhledu`, kt.bg === pole(preset), `${kt.bg} místo ${pole(preset)}`);
    check(`${theme} · tělo píše Alegreya Sans`, /^'?Alegreya Sans'?,/.test(kt.roles.body) && kt.used.includes("Alegreya Sans"), kt.roles.body + " · na stránce " + kt.used.join(", "));
    check(`${theme} · nadpisy píše Alegreya`, /^'?Alegreya'?,/.test(kt.roles.display) && kt.used.includes("Alegreya"), kt.roles.display);
    check(`${theme} · popisky píše Alegreya Sans Meta`, /^'?Alegreya Sans Meta'?,/.test(kt.roles.tag) && kt.used.includes("Alegreya Sans Meta"), kt.roles.tag);
    check(`${theme} · žádné viditelné slovo není v náhradním písmu prohlížeče`, kt.cizi.length === 0, kt.cizi.join(" | "));
    check(`${theme} · bez chyby stránky`, c.errs.length === 0, c.errs.join(" | "));

    if (hasMain) {
      const m = await openApp(MAIN_BASE, { theme });
      const mt = await tokensOf(m.page);
      check(`${theme} · vzhled je v obou domech týž`, kt.appearance === mt.appearance, `klient ${kt.appearance} · osobní ${mt.appearance}`);
      check(`${theme} · pole je v obou domech totéž`, kt.bg === mt.bg, `klient ${kt.bg} · osobní ${mt.bg}`);
      check(`${theme} · inkoust je v obou domech týž`, kt.color === mt.color, `klient ${kt.color} · osobní ${mt.color}`);
      for (const [role, jmeno] of [["body", "tělo"], ["display", "nadpisy"], ["tag", "popisky"]]) {
        check(`${theme} · ${jmeno} píšou oba domy týmž řezem`, kt.roles[role] === mt.roles[role], `klient ${kt.roles[role]} · osobní ${mt.roles[role]}`);
      }
      check(`${theme} · lišta prohlížeče má v obou domech tutéž barvu`, kt.meta === mt.meta, `klient ${kt.meta} · osobní ${mt.meta}`);
      await m.ctx.close();
    } else {
      skip(`${theme} · srovnání s osobní aplikací`, "../tanmay-web/dist neexistuje");
    }
    await c.ctx.close();
  }

  // --------------------------------------------------------------
  // 2 · JAZYK · výchozí sestava písma je webová: Alegreya v obou jazycích.
  //     (Sestava „Původní" dál nese EB Garamond česky a Cormorant anglicky.)
  // --------------------------------------------------------------
  for (const [lang, face] of [["cs", "Alegreya"], ["en", "Alegreya"]]) {
    const c = await openApp(BASE, { lang });
    const html = await c.page.evaluate(() => document.documentElement.lang);
    check(`${lang} · dokument má jazyk pro odečítač obrazovky`, html === lang, html);
    // Wordmark je Cormorant v obou jazycích (v „tanmay" není diakritika),
    // takže se ptáme na nadpisy uvnitř stránky, ne na logo v panelu.
    const fonts = await c.page.evaluate(() => {
      const root = document.querySelector(".tm-page") || document.body;
      return [...root.querySelectorAll("div,span,h1,h2,h3")]
        .map((e) => getComputedStyle(e).fontFamily).filter((f) => /Garamond|Alegreya/.test(f));
    });
    check(`${lang} · displejové písmo je ${face}`, fonts.some((f) => f.indexOf("\"" + face + "\"") === 0 || f.indexOf("'" + face + "'") === 0 || f.indexOf(face + ",") === 0), fonts.slice(0, 2).join(" | "));
    await c.ctx.close();
  }

  // --------------------------------------------------------------
  // 3 · MAPA DOMU · co je vidět a co ne
  // --------------------------------------------------------------
  {
    const vsechny = [...CLIENT_ALWAYS, ...CLIENT_OPTIONAL, ...CLIENT_NEVER, ...CLIENT_HIDDEN];
    check("sada zná jméno každé místnosti, kterou role jmenují", vsechny.every((k) => JMENO[k]), vsechny.filter((k) => !JMENO[k]).join(", "));

    // Nový člověk: nic volitelného si nezapnul.
    const c = await openApp(BASE);
    jeDum("mapa", await tokensOf(c.page));
    const txt = await bocniPanel(c.page);
    for (const key of CLIENT_ALWAYS) check(`boční panel drží ${JMENO[key]}`, vMape(txt, key));
    for (const key of CLIENT_OPTIONAL) check(`${JMENO[key]} je volitelná místnost a bez zapnutí v mapě není`, !vMape(txt, key));
    for (const key of CLIENT_NEVER) check(`${JMENO[key]} v klientské aplikaci nejsou vůbec`, !vMape(txt, key));
    for (const key of CLIENT_HIDDEN) check(`${JMENO[key]} do mapy domu nepatří`, !vMape(txt, key));

    // Každá stálá místnost se otevře, drží řezy domu a nepřeteče.
    for (const key of CLIENT_ALWAYS) {
      await c.page.evaluate((jmeno) => { const b = [...document.querySelectorAll(".tm-sidebar button")].find((x) => (x.textContent || "").trim() === jmeno); if (b) b.click(); }, JMENO[key]);
      await c.page.waitForTimeout(700);
      const t = await tokensOf(c.page);
      const over = await c.page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));
      check(`${JMENO[key]} · každé viditelné slovo je v řezu domu`, t.cizi.length === 0, t.cizi.join(" | "));
      check(`${JMENO[key]} · místnost nepřetéká do strany`, over === 0, "přesah " + over + "px");
    }
    check("mapa · stálé místnosti se otevřou bez chyby stránky", c.errs.length === 0, c.errs.join(" | "));
    await c.ctx.close();

    // Člověk, který si zapnul všechno, co smí.
    const v = await openApp(BASE, { modules: CLIENT_OPTIONAL });
    const plna = await bocniPanel(v.page);
    for (const key of CLIENT_OPTIONAL) check(`po zapnutí je ${JMENO[key]} v mapě`, vMape(plna, key));
    for (const key of CLIENT_NEVER) check(`${JMENO[key]} nepřibudou ani tehdy`, !vMape(plna, key));
    check("mapa se vším zapnutým · bez chyby stránky", v.errs.length === 0, v.errs.join(" | "));
    await v.ctx.close();
  }

  // --------------------------------------------------------------
  // 4 · MOBIL · dok, přetečení, velikost cílů
  // --------------------------------------------------------------
  for (const [w, h, name] of [[390, 844, "390px"], [834, 1112, "834px"], [1440, 900, "1440px"]]) {
    for (const theme of ["light", "dark"]) {
      const c = await openApp(BASE, { w, h, theme });
      jeDum(`${name} · ${theme}`, await tokensOf(c.page));
      const over = await c.page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));
      check(`${name} · ${theme} · stránka nepřetéká do strany`, over === 0, "přesah " + over + "px");
      // Stejná míra, jakou používá osobní aplikace ve své vlastní zkoušce:
      // 26 × 26, jen to, co je opravdu na obrazovce, bez kalendářních šipek.
      const small = await c.page.evaluate(() => {
        const bad = [];
        for (const el of document.querySelectorAll("button")) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if (r.top > window.innerHeight || r.bottom < 0) continue;
          if (/^[‹›×]/.test((el.innerText || "").trim())) continue;
          if (el.classList.contains("tm-wb-dot") || el.classList.contains("tm-wb-mark")) continue;
          if (r.height < 26 || r.width < 26) bad.push((el.innerText || el.title || el.getAttribute("aria-label") || "?").slice(0, 20) + " " + Math.round(r.width) + "×" + Math.round(r.height));
        }
        return bad.slice(0, 6);
      });
      check(`${name} · ${theme} · tlačítka mají kam šlápnout`, small.length === 0, small.join(" | "));
      check(`${name} · ${theme} · bez chyby stránky`, c.errs.length === 0, c.errs.join(" | "));
      if (w === 390) {
        const dock = await c.page.evaluate(() => {
          const nav = document.querySelector(".tm-tabbar");
          if (!nav) return null;
          const labels = [...nav.querySelectorAll("button")].map((b) => b.innerText.trim()).filter(Boolean);
          const r = nav.getBoundingClientRect();
          return { labels, bottom: Math.round(r.bottom), vh: window.innerHeight, visible: getComputedStyle(nav).display !== "none" };
        });
        check(`390px · ${theme} · dok je vidět`, !!dock && dock.visible, JSON.stringify(dock && dock.labels));
        if (dock && dock.visible) {
          const uniq = [...new Set(dock.labels.map((x) => x.toUpperCase()))];
          check(`390px · ${theme} · dok drží všechny stálé místnosti`, CLIENT_ALWAYS.every((k) => uniq.includes(JMENO[k].toUpperCase())), uniq.join(","));
          check(`390px · ${theme} · dok nenabízí místnost, kterou si člověk nezapnul`, CLIENT_OPTIONAL.every((k) => !uniq.includes(JMENO[k].toUpperCase())), uniq.join(","));
          check(`390px · ${theme} · dok nezavádí obecné Více`, uniq.every((x) => !/^V[ÍI]CE$/.test(x)), uniq.join(","));
          check(`390px · ${theme} · dok sedí u dolní hrany`, Math.abs(dock.bottom - dock.vh) <= 2, `${dock.bottom} vs ${dock.vh}`);
        }
      }
      await c.ctx.close();
    }
  }

  // --------------------------------------------------------------
  // 5 · VOLBA VZHLEDU PŘEŽIJE ZAVŘENÍ
  // --------------------------------------------------------------
  {
    // Bez uložené volby dům otevírá výchozí vzhled, ať je systém ve dne nebo
    // v noci: od sjednocení na osm vzhledů systémové schéma nerozhoduje.
    for (const scheme of ["light", "dark"]) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: scheme });
      const page = await ctx.newPage();
      await page.goto(BASE, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(1000);
      const t = await tokensOf(page);
      check(`systém ${scheme === "light" ? "ve dne" : "v noci"} · bez uložené volby se otevře Zápisník`, t.appearance === "notebook" && t.bg === pole("notebook"), `${t.appearance} · ${t.bg}`);
      await ctx.close();
    }
    // Každý z osmi vzhledů: uložená volba přežije načtení a prohlížeč nakreslí
    // přesně to, co o vzhledu říká rejstřík. Bez init skriptu · volba se má
    // vzít z úložiště, ne z toho, co jí zkouška podstrčí při každém načtení.
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(800);
    for (const id of APPEARANCE_PRESET_IDS) {
      await page.evaluate((id) => localStorage.setItem("tm-appearance-v3", JSON.stringify({ version: 5, preset: id })), id);
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForTimeout(900);
      const t = await tokensOf(page), a = documentThemeAttrs(id);
      check(`${id} · volba přežije načtení`, t.appearance === a["data-appearance"] && t.mode === a["data-color-mode"] && t.grammar === a["data-frame-grammar"], `${t.appearance} · ${t.mode} · ${t.grammar}`);
      check(`${id} · pole je pole z rejstříku`, t.bg === pole(id), `${t.bg} místo ${pole(id)}`);
      check(`${id} · barva lišty prohlížeče jde s motivem`, t.meta.toLowerCase() === pwaThemeColor(id).toLowerCase(), `${t.meta} místo ${pwaThemeColor(id)}`);
    }
    // Volba, která mezi vzhledy už není, nesmí dům rozbít: otevře se výchozí.
    await page.evaluate(() => localStorage.setItem("tm-appearance-v3", JSON.stringify({ version: 3, preset: "signature-night" })));
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(900);
    const stara = await tokensOf(page);
    check("zrušený vzhled v úložišti · otevře se výchozí", stara.appearance === DEFAULT_PRESET && stara.bg === pole(DEFAULT_PRESET), `${stara.appearance} · ${stara.bg}`);
    await ctx.close();
  }

  // --------------------------------------------------------------
  // 6 · KLÁVESNICE A ODEČÍTAČ
  // --------------------------------------------------------------
  // Jméno tlačítka se nečte z atributů, ale z téhož stromu přístupnosti, který
  // dostane odečítač. Tlačítko pojmenované ikonou uvnitř tak jméno má, skryté
  // tlačítko se nepočítá, a opravdu němé tlačítko se neschová.
  for (const [w, h, name] of [[1280, 900, "stůl"], [390, 844, "telefon"]]) {
    const c = await openApp(BASE, { w, h });
    jeDum(`odečítač · ${name}`, await tokensOf(c.page));
    const focusable = await c.page.evaluate(() => [...document.querySelectorAll("button,a[href],input,select,textarea,[tabindex]:not([tabindex='-1'])")].length);
    check(`${name} · klávesnice se má čeho chytit`, focusable > 5, String(focusable));
    const cdp = await c.ctx.newCDPSession(c.page);
    const { nodes } = await cdp.send("Accessibility.getFullAXTree");
    const tlacitka = nodes.filter((n) => !n.ignored && n.role && n.role.value === "button");
    const nema = tlacitka.filter((n) => !((n.name && n.name.value) || "").trim());
    const kde = [];
    for (const n of nema.slice(0, 4)) {
      try { kde.push((await cdp.send("DOM.getOuterHTML", { backendNodeId: n.backendDOMNodeId })).outerHTML.replace(/\s+/g, " ").slice(0, 90)); } catch { kde.push("?"); }
    }
    check(`${name} · odečítač vidí tlačítka`, tlacitka.length > 5, String(tlacitka.length));
    check(`${name} · žádné tlačítko není beze jména`, nema.length === 0, nema.length + " bez jména · " + kde.join(" | "));
    await c.ctx.close();
  }
} catch (e) {
  // Chybějící prvek je nález jako každý jiný: vypíše se s tím, co prošlo.
  check("sada doběhla do konce", false, String(e && e.message || e).split("\n")[0]);
} finally {
  await browser.close();
  srv.close();
  if (msrv) msrv.close();
}

for (const line of R) console.log(line);
console.log(failed ? `\n${failed} kontrol selhalo` : `\nvše prošlo · ${R.length - skipped} kontrol${skipped ? ` · ${skipped} přeskočeno` : ""}`);
process.exit(failed ? 1 : 0);
