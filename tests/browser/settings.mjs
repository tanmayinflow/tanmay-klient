// NASTAVENÍ · sedm sekcí, jedna sazba, nic dvakrát.
//
// Od 2026-12-10 má Nastavení v osobní i klientské aplikaci stejné uspořádání:
//   Účet · Vzhled a jazyk · Stránky a navigace · Chování · Kalendář (a připomínky)
//   · Data a zálohy · O aplikaci
// Dřív to bylo jedenáct sekcí v různém pořadí, tři volné řádky nahoře, dvě tlačítka
// pro tutéž zálohu a písmo od 12 do 19 px. Tahle sada hlídá, že se to nevrátí:
//   1 · sekce a jejich pořadí, co je nad nimi
//   2 · každé nastavení je právě jednou a ve správné sekci
//   3 · jedna sazba: žádné náhradní písmo, tlačítka na prst, jména pro odečítač
//   4 · jazyk se přepíná v sekci Vzhled a jazyk
//   5 · zapamatovaná sekce, která zanikla, otevře tu, kam se přestěhovala
//
// Soubor je v obou repozitářích stejný; liší se jen tím, co která aplikace má.
//   npm run build && node tests/browser/settings.mjs            (osobní)
//   TM_ROLE=client node tests/browser/settings.mjs              (klientská)
import { createServer, state } from "./server.mjs";

let chromium;
try { ({ chromium } = await import("playwright-core")); }
catch { console.log("SKIP · playwright-core není k dispozici (npm i -D playwright-core)"); process.exit(0); }
const EXE = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const PORT = Number(process.env.PORT || 8812), BASE = "http://localhost:" + PORT;
const KLIENT = process.env.TM_ROLE === "client";

// ---- co má kde být ----------------------------------------------------------
const SEKCE = KLIENT
  ? ["Účet", "Vzhled a jazyk", "Stránky a navigace", "Chování", "Kalendář", "Data a zálohy", "O aplikaci"]
  : ["Účet", "Vzhled a jazyk", "Stránky a navigace", "Chování", "Kalendář a připomínky", "Data a zálohy", "O aplikaci"];
const SECTIONS_EN = KLIENT
  ? ["Account", "Appearance and language", "Pages and navigation", "Behaviour", "Calendar", "Data and backups", "About"]
  : ["Account", "Appearance and language", "Pages and navigation", "Behaviour", "Calendar and reminders", "Data and backups", "About"];
const NAHORE = KLIENT ? ["Zamčeno: klepni pro editaci", "Sdílení s trenérem"] : ["Zamčeno: klepni pro editaci"];
// Text, který musí být v celém Nastavení právě jednou, a sekce, kde má být.
const JEDNOU = [
  ["Odhlásit se", 0], ["Přihlásit se jiným účtem", 0], ["Odeslat teď", 0], ["SYNCHRONIZACE", 0], ["PŘIPOJENÍ AI", 0],
  ["Použít výchozí motiv", 1], ["PODKLADY A HLOUBKA", 1], ["PÍSMO", 1], ["Velikost textu", 1], ["Jazyk", 1],
  ["Pořadí v dolním doku", 2], ["Kam se otevírá dům", 2], ["Přepínání stránek tahem", 2],
  ["Přechody", 3], ["Odezva dotykem", 3], ["Nechat displej svítit při čtení", 3], ["Nechat displej svítit při soustředění", 3], ["Kontrola pravopisu při psaní", 3],
  ...(KLIENT ? [] : [["Ptát se před vyhozením do koše", 3], ["Připomínky praxe", 4]]),
  ["Jak propojení funguje", 4],
  ["Připravit úplnou zálohu", 5], ["Stáhnout pouze texty a data", 5], ["Kontrola místního uložení", 5], ["Vynulovat praxi", 5],
  ["Průvodce aplikací", 6], ["Zdroje", 6], ["Verze", 6],
];
// Co po úklidu nesmí zůstat nikde.
const PRYC = ["Stáhnout textovou zálohu", "Sdílené produktové jádro", "Jazyk · čeština / angličtina"];

const srv = createServer(); await new Promise((r) => srv.listen(PORT, r));
const R = []; let failed = 0;
const check = (n, ok, x = "") => { if (!ok) failed++; R.push((ok ? "PASS " : "FAIL ") + n + (x ? " — " + x : "")); };

let browser;
try { browser = await chromium.launch({ executablePath: EXE, args: ["--no-sandbox"] }); }
catch (e) { console.log("SKIP · Chromium se nepodařilo spustit: " + e.message); srv.close(); process.exit(0); }

const otevri = async ({ w = 390, h = 844, lang = "cs", pred = null, url = BASE } = {}) => {
  state.doc = null;
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const chyby = []; page.on("pageerror", (e) => chyby.push(String(e).split("\n")[0]));
  await page.addInitScript(([l, klient, extra]) => {
    localStorage.setItem("tm-lang", l); localStorage.setItem("tmGuideVersion", "999");
    if (klient) {
      localStorage.setItem("tm_owner_v1", "aaaaaaaaaaaaaaaa");
      if (!localStorage.getItem("tanmay_coll_v1")) { localStorage.setItem("tanmay_coll_v1", JSON.stringify({ modules: [] })); localStorage.setItem("tanmay_edits_v1", "{}"); }
    }
    for (const [k, v] of Object.entries(extra || {})) localStorage.setItem(k, v);
  }, [lang, KLIENT, pred]);
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(1300);
  // Ozubené kolo je na telefonu v zásuvce, na stole v levém sloupci; jde se podle jména v DOMu.
  await page.evaluate(() => { const b = [...document.querySelectorAll("button")].find((x) => /^(Nastavení|Settings)$/.test((x.textContent || "").trim()) || /^(Nastavení|Settings)$/.test(x.title || "")); if (b) b.click(); });
  await page.waitForTimeout(700);
  return { ctx, page, chyby, arch: page.getByRole("dialog").last() };
};
const hlavicky = (arch) => arch.locator(".tm-settings > div > button[aria-expanded]");
const jmenaSekci = (arch) => hlavicky(arch).allInnerTexts().then((xs) => xs.map((x) => x.trim()));
const otevriSekci = async (s, i) => {
  const h = hlavicky(s.arch).nth(i);
  if ((await h.getAttribute("aria-expanded")) !== "true") { await h.click(); await s.page.waitForTimeout(450); }
  return h.locator("xpath=following-sibling::*[1]");
};

try {
  // ==== 1 · sekce a pořadí, na telefonu i na stole ============================
  for (const [w, h, kde] of [[390, 844, "telefon"], [1440, 900, "stůl"]]) {
    const s = await otevri({ w, h });
    const jmena = await jmenaSekci(s.arch);
    check(`${kde} 1a · sedm sekcí v dohodnutém pořadí`, JSON.stringify(jmena.map((x) => x.toUpperCase())) === JSON.stringify(SEKCE.map((x) => x.toUpperCase())), jmena.join(" · "));
    const nad = await s.arch.evaluate((d) => {
      const prvni = d.querySelector(".tm-settings > div > button[aria-expanded]");
      return [...d.querySelectorAll(".tm-settings > button")].filter((b) => prvni.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING).map((b) => (b.innerText || "").trim().replace(/^[●✎?]\s*/, "").replace(/\s+/g, " "));
    });
    check(`${kde} 1b · nad sekcemi je jen datum${KLIENT ? ", zámek úprav a sdílení" : " a zámek úprav"}`, nad.length === NAHORE.length + 1 && NAHORE.every((x) => nad.includes(x)) && /\d{1,2}\. ?\d{1,2}\. ?\d{4}/.test(nad[0]), nad.join(" | "));
    check(`${kde} 1c · po otevření jsou všechny sekce sbalené`, (await hlavicky(s.arch).evaluateAll((xs) => xs.filter((x) => x.getAttribute("aria-expanded") === "true").length)) === 0);
    await otevriSekci(s, 0); await otevriSekci(s, 3);
    check(`${kde} 1d · otevřená je vždy jen jedna sekce`, (await hlavicky(s.arch).evaluateAll((xs) => xs.filter((x) => x.getAttribute("aria-expanded") === "true").length)) === 1);
    check(`${kde} 1 · bez chyby stránky`, s.chyby.length === 0, s.chyby.slice(0, 2).join(" | "));
    await s.ctx.close();
  }

  // ==== 2 a 3 · obsah sekcí a jedna sazba =====================================
  {
    const s = await otevri();
    const texty = [], cizi = [], maleTlacitka = [], nema = [];
    for (let i = 0; i < SEKCE.length; i++) {
      const telo = await otevriSekci(s, i);
      texty.push(await telo.innerText());
      const nalez = await telo.evaluate((body) => {
        const rez = (v) => v.split(",")[0].replace(/['"]/g, "").trim();
        const css = getComputedStyle(document.documentElement);
        const dovolene = ["--tm-font-body", "--tm-font-display", "--tm-font-tag", "--tm-font-logo", "--tm-font-reading"].map((n) => rez(css.getPropertyValue(n))).filter(Boolean);
        const videt = (e) => { const r = e.getBoundingClientRect(); const c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.visibility !== "hidden"; };
        const cizi = [], male = [];
        for (const e of body.querySelectorAll("*")) {
          if (!videt(e) || e.closest(".tm-type-preview, [data-type-preview]")) continue;
          const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
          if (!/\p{L}{2,}/u.test(own)) continue;
          const f = rez(getComputedStyle(e).fontFamily);
          // Ukázky písem v sekci Vzhled a jazyk smějí psát svou vlastní sestavou.
          if (!dovolene.includes(f) && !/^Tanmay (Book|Clear) /.test(f) && !/Garamond/.test(f)) cizi.push(f + " · „" + own.slice(0, 26) + "“");
        }
        // Tlačítko s rámečkem nebo výplní je tlačítko akce nebo volba: musí jít trefit prstem.
        for (const b of body.querySelectorAll("button, a[download]")) {
          if (!videt(b) || b.getAttribute("role") === "switch") continue;
          const c = getComputedStyle(b), r = b.getBoundingClientRect();
          const ramecek = c.borderTopStyle !== "none" && c.borderTopWidth !== "0px";
          if (ramecek && r.height < 44) male.push((b.innerText || b.getAttribute("aria-label") || "?").trim().slice(0, 22) + " " + Math.round(r.height) + " px");
        }
        return { cizi, male };
      });
      cizi.push(...nalez.cizi.map((x) => SEKCE[i] + ": " + x)); maleTlacitka.push(...nalez.male.map((x) => SEKCE[i] + ": " + x));
    }
    // Jména pro odečítač se čtou z téhož stromu přístupnosti, který dostane.
    const cdp = await s.ctx.newCDPSession(s.page);
    const { nodes } = await cdp.send("Accessibility.getFullAXTree");
    for (const n of nodes) if (!n.ignored && n.role && ["button", "switch", "combobox"].includes(n.role.value) && !((n.name && n.name.value) || "").trim()) nema.push(n.role.value);

    const vsechno = texty.join("\n");
    const kolikrat = (hledane) => vsechno.split(hledane).length - 1;
    for (const [co, kde] of JEDNOU) {
      // Krátká slova (Jazyk, Verze, Zdroje, Přechody) se hledají jako celý řádek.
      const radky = (t) => t.split("\n").map((x) => x.trim());
      const pocet = co.length <= 9 ? radky(vsechno).filter((x) => x === co || x.toUpperCase() === co).length : kolikrat(co);
      const tady = co.length <= 9 ? radky(texty[kde]).some((x) => x === co || x.toUpperCase() === co) : texty[kde].includes(co);
      check(`2 · „${co}" je jednou, v sekci ${SEKCE[kde]}`, pocet === 1 && tady, `nalezeno ${pocet}×${tady ? "" : ", v té sekci chybí"}`);
    }
    for (const co of PRYC) check(`2 · „${co}" už v Nastavení není`, !vsechno.includes(co) && !(await s.arch.innerText()).includes(co));
    check("3a · žádné slovo v Nastavení není v náhradním písmu prohlížeče", cizi.length === 0, cizi.slice(0, 4).join(" | "));
    check("3b · tlačítka a volby mají aspoň 44 px na prst", maleTlacitka.length === 0, maleTlacitka.slice(0, 5).join(" | "));
    check("3c · žádné tlačítko, přepínač ani výběr není beze jména", nema.length === 0, nema.join(", "));
    // Dlouhé vysvětlení kalendáře je sbalené, dokud si o něj člověk neřekne.
    const kal = await otevriSekci(s, 4);
    check("3d · dlouhé vysvětlení kalendáře je schované pod jeden řádek", (await kal.locator("details[data-settings-how]").first().evaluate((d) => d.open)) === false);
    const data = await otevriSekci(s, 5);
    check("3e · úložiště a limity jsou schované pod jeden řádek", (await data.locator("details[data-settings-how]").first().evaluate((d) => d.open)) === false);
    check("2–3 · bez chyby stránky", s.chyby.length === 0, s.chyby.slice(0, 2).join(" | "));
    await s.ctx.close();
  }

  // ==== 4 · jazyk ===============================================================
  {
    const s = await otevri();
    const vzhled = await otevriSekci(s, 1);
    await vzhled.getByRole("button", { name: "English", exact: true }).click(); await s.page.waitForTimeout(700);
    const en = await jmenaSekci(s.arch);
    check("4a · volba English přepne Nastavení do angličtiny", JSON.stringify(en.map((x) => x.toUpperCase())) === JSON.stringify(SECTIONS_EN.map((x) => x.toUpperCase())), en.join(" · "));
    check("4b · dokument hlásí nový jazyk", (await s.page.evaluate(() => document.documentElement.lang)) === "en");
    const zpet = await otevriSekci(s, 1);
    await zpet.getByRole("button", { name: "Čeština", exact: true }).click(); await s.page.waitForTimeout(700);
    check("4c · a volba Čeština ho vrátí", (await jmenaSekci(s.arch))[1].toUpperCase() === "VZHLED A JAZYK");
    check("4 · bez chyby stránky", s.chyby.length === 0, s.chyby.slice(0, 2).join(" | "));
    await s.ctx.close();
  }

  // ==== 5 · zaniklá sekce ======================================================
  {
    const s = KLIENT ? await otevri({ url: BASE + "/?settings=ai" }) : await otevri({ pred: { tmSetSec: "sync" } });
    // Klientská aplikace se z odkazu ?settings=ai otevře rovnou v Nastavení.
    const otevrene = await hlavicky(s.arch).evaluateAll((xs) => xs.filter((x) => x.getAttribute("aria-expanded") === "true").map((x) => (x.innerText || "").trim().toUpperCase()));
    check(KLIENT ? "5 · odkaz na připojení AI otevře sekci Účet" : "5 · zapamatovaná Synchronizace otevře sekci Účet", JSON.stringify(otevrene) === JSON.stringify(["ÚČET"]), otevrene.join(", ") || "nic otevřeného");
    await s.ctx.close();
  }
} catch (e) {
  check("sada doběhla do konce", false, String(e && e.message || e).split("\n")[0]);
} finally {
  await browser.close();
  srv.close();
}
console.log(R.join("\n"));
console.log(failed ? "\n" + failed + " FAIL" : "\nvše prošlo · " + R.length + " kontrol");
process.exit(failed ? 1 : 0);
