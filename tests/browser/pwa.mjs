// PWA A SERVISNÍ PRACOVNÍK · registrace, offline start, a hlavně to, co se
// smí a nesmí dostat do mezipaměti.
// Vyžaduje Chromium a playwright-core; kde nejsou, zkouška se přeskočí.
//   npm run build && node tests/browser/pwa.mjs
import { createServer, ZKUSEBNI_VLASTNIK } from "./server.mjs";
let chromium;
try { ({ chromium } = await import("playwright-core")); }
catch { console.log("SKIP · playwright-core není k dispozici (npm i -D playwright-core)"); process.exit(0); }
const EXE = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const PORT = Number(process.env.PORT || 8871), BASE = "http://localhost:" + PORT;

const srv = createServer(); await new Promise((r) => srv.listen(PORT, r));
const R = []; let failed = 0;
const check = (n, ok, x = "") => { if (!ok) failed++; R.push((ok ? "PASS " : "FAIL ") + n + (x ? " — " + x : "")); };

let browser;
try { browser = await chromium.launch({ executablePath: EXE, args: ["--no-sandbox"] }); }
catch (e) { console.log("SKIP · Chromium se nepodařilo spustit: " + e.message); srv.close(); process.exit(0); }

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(String(e).split("\n")[0]));
  await page.addInitScript((vlastnik) => { localStorage.setItem("tm-lang", "cs"); if (!localStorage.getItem("tanmay_coll_v1")) { localStorage.setItem("tm_owner_v1", vlastnik); localStorage.setItem("tanmay_coll_v1", JSON.stringify({ modules: ["praxe","trenink","denik","kompas","zapisnik","prameny","hospodareni"] })); } }, ZKUSEBNI_VLASTNIK);
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);

  const reg = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return { has: !!r, active: !!(r && r.active) }; });
  check("servisní pracovník se zaregistruje", reg.has && reg.active, JSON.stringify(reg));

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  const klice = await page.evaluate(() => caches.keys());
  check("shell je v mezipaměti", klice.some((k) => k.startsWith("shell-")), klice.join(","));
  check("index.html je uložený pro offline", await page.evaluate(async () => { const k = (await caches.keys()).find((x) => x.startsWith("shell-")); return !!(await (await caches.open(k)).match("/index.html")); }));

  // Chybějící soubor se na tomhle hostingu vrací jako index.html se stavem 200.
  // Kdyby se takový dokument uložil pod adresou souboru, zůstal by tam i po
  // nasazení opravy a soubor by byl rozbitý natrvalo.
  const spatne = await page.evaluate(async () => {
    const url = "/assets/neexistujici-" + Math.floor(Date.now() / 1000) + ".js";
    await fetch(url).catch(() => {});
    await new Promise((r) => setTimeout(r, 400));
    for (const k of await caches.keys()) {
      const hit = await (await caches.open(k)).match(url);
      if (hit) return { cached: true, cache: k, type: hit.headers.get("content-type") };
    }
    return { cached: false };
  });
  check("chybějící soubor se neuloží jako HTML pod svou adresou", !spatne.cached, JSON.stringify(spatne));

  const training = await page.evaluate(() => document.querySelector('meta[name="tanmay-training-offline"]')?.content);
  check("training chunk is identified without preloading it on startup", /^\/assets\/trenink-data-[\w-]{8,}\.js$/.test(training)
    && await page.evaluate(path => !document.querySelector('link[rel="modulepreload"][href="' + path + '"]'), training));
  if (training) {
    const cached = await page.waitForFunction(async path => !!(await caches.match(path)), training, { timeout: 15000 }).then(() => true, () => false);
    check("training chunk available before opening Training", cached);
  }
  await ctx.setOffline(true);
  if (training) {
    const offline = await page.evaluate(async path => {
      const response = await fetch(path);
      return response.ok && /javascript/i.test(response.headers.get("content-type")) && (await response.blob()).size > 0;
    }, training).catch(() => false);
    check("training chunk available offline through the service worker", offline);
  }
  const doslo = await page.goto(BASE, { waitUntil: "domcontentloaded" }).then(() => true).catch(() => false);
  await page.waitForTimeout(1500);
  const vykresleno = await page.evaluate(() => !!document.querySelector("#root") && document.querySelector("#root").children.length > 0).catch(() => false);
  check("aplikace nastartuje offline", doslo && vykresleno);
  await ctx.setOffline(false);

  await page.goto(BASE, { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1500);
  const apiVCache = await page.evaluate(async () => {
    for (const k of await caches.keys()) for (const req of await (await caches.open(k)).keys()) if (new URL(req.url).pathname === "/api/state") return k;
    return null;
  });
  check("odpověď /api/state není v mezipaměti", apiVCache === null, String(apiVCache));
  check("bez chyby stránky", errs.length === 0, errs.slice(0, 2).join(" | "));
  await ctx.close();
} catch (e) { check("harness", false, e.message); }
await browser.close(); srv.close();
console.log(R.join("\n"));
process.exit(failed ? 1 : 0);
