// Pravidla, která se nedají ověřit spuštěním, ale dají se ověřit ve zdroji.
// Každé z nich je popis chyby, která se sem už jednou dostala.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/App.tsx"), "utf8");
const sw = readFileSync(join(root, "public/sw.js"), "utf8");

test("persistColl se nevolá s hotovým objektem", () => {
  // `persistColl({ ...coll, … })` posílá dovnitř snímek z renderu. Dva takové
  // zápisy v jednom kole Reactu se přepíšou a druhý vrátí zbytek dokumentu
  // do stavu před prvním.
  const hits = [...app.matchAll(/persistColl\(\s*\{/g)].length;
  assert.equal(hits, 0, "nalezeno " + hits + " volání v objektovém tvaru");
});

test("vyprázdnění prostoru pro nového vlastníka se nepočítá jako zápis člověka", () => {
  // Prostor se vyprázdní, když na zařízení leží data jiného nebo neznámého účtu.
  // Odesílací smyčka to četla jako místní změnu: úvodní čtení pak dokument ze
  // serveru nepřevzalo, zeptalo se „Mezitím psalo jiné zařízení" a volba
  // „Nechat moji" přepsala klientův dokument na serveru prázdným.
  // Chování hlídá tests/browser/account-switch.mjs; tady jen, aby řádek nezmizel.
  const reset = app.match(/resetDocument: notice => \{[\s\S]{0,1200}?setOwnerSwitched\(notice\);/);
  assert.ok(reset, "resetDocument nenalezen");
  assert.match(reset[0], /_lastSynced\.current = _serializeDoc\(COLL_EMPTY\(\), \{\}\); _dirty\.current = false;/);
});

test("návrat k záložce zná přihlášený účet", () => {
  // Obsluha visibilitychange ověřuje účet přes `ownerId`. Bez něj v závislostech
  // si držela hodnotu z prvního vykreslení (null), ověření pokaždé selhalo
  // a zařízení bez rozepsané změny novější verzi ze serveru nikdy samo nepřevzalo.
  // Chování hlídá tests/browser/sync-conflict.mjs (3a) s TM_ROLE=client.
  const efekt = app.match(/const onVis = async \(\) => \{[\s\S]{0,1800}?document\.removeEventListener\("visibilitychange", onVis\);[\s\S]{0,400}?\}, \[([^\]]*)\]\);/);
  assert.ok(efekt, "obsluha návratu k záložce nenalezena");
  assert.match(efekt[0], /clientAccount\.isCurrent\(ownerId\)/);
  assert.ok(efekt[1].split(",").map((x) => x.trim()).includes("ownerId"), "závislosti: [" + efekt[1] + "]");
});

test("trenérská správa klientů v klientském sestavení vůbec není", () => {
  // Dřív tu ležel celý kokpit trenéra a jen se k němu nedalo dojít: cesta
  // vracela null a `klFetch` odmítal. Plot okolo mrtvého kódu je slabší
  // hranice než ten kód nemít. Teď ho tu nemáme.
  assert.equal([...app.matchAll(/["'`]\/api\/klienti/g)].length, 0, "žádná trenérská cesta");
  for (const n of ["PageKlienti", "KlRosterCard", "KlTabPrehled", "KlBrief", "klFetch", "useKlienti"]) {
    assert.doesNotMatch(app, new RegExp("\\b" + n + "\\b"), n + " nemá v klientském sestavení co dělat");
  }
});

test("místnost trenéra není v klientské aplikaci směrovaná", () => {
  assert.doesNotMatch(app, /case\s+"klienti"/);
  assert.match(app, /case\s+"hospodareni": return <PagePersonalFinances/);
  assert.match(app, /case\s+"socsite": return <PageContentWorkshop/);
  assert.match(app, /await fetchContentLibrary\(clientFetch\)/);
  assert.match(app, /await prepareContentClientMigration\(_collRef\.current,snapshot\)/);
  assert.match(app, /clientAccount\.isCurrent\(owner\)\?mergeContentSnapshot\(migrate\(prev\),snapshot,NB_DEFAULT_TAGS\):prev/);
  assert.doesNotMatch(app, /CONTENT_OWNER_SNAPSHOT|defaultContentSnapshot|combineApprovedContentSnapshot/);
  assert.doesNotMatch(app, /SOC_DOCS|SOC_HOOKS_SEED|SOC_PILIRE_SEED|finOsvcSeed|Birthday gift for sister/);
});

test("shared Mandala uses the client's own empty gallery and recitation state", () => {
  assert.match(app, /case\s+"mandala": return <PageMandala/);
  assert.doesNotMatch(app, /\bMALA_DEFAULT\b/);
  assert.match(app, /const malaList = \(\) => coll.mala \|\| \[\]/);
});

test("střídání účtu odklidí i média předchozího člověka", () => {
  const fn = app.slice(app.indexOf("function ownerQuarantine"), app.indexOf("const clientAccount"));
  assert.ok(fn.includes("tm_pinned"), "registr připnutých");
  assert.ok(fn.includes('caches.delete("pinned")'), "mezipaměť připnutých médií");
  assert.ok(fn.includes('"tm_files_namespace"'), "místní přílohy mají vlastní zachovaný prostor");
  assert.ok(fn.includes('archive.put(request, response)'), "připnutá média se před přepnutím zachovají");
  assert.doesNotMatch(fn, /deleteDatabase/, "offline přílohy předchozího účtu se nesmějí zničit");
  assert.ok(fn.includes("__owner_"), "obsah se odkládá, nemaže");
});

test("synchronizace nezačne dřív, než padne identita", () => {
  assert.match(app, /if \(ownerId === null\) return;/);
});

test("selhání zápisu do úložiště se ohlásí", () => {
  assert.match(app, /function saveColl\(c\)[^\n]*saveClientDocument\(LS_COLL, c, "coll"\)/);
  assert.match(app, /function saveEdits\(e\)[^\n]*saveClientDocument\(LS_KEY, e, "edits"\)/);
  assert.match(app, /clientDraftDestination\(key, owner, ownerLoad\(\), recoveryTab\);\s*return TM_LOCAL_WRITER\.write\(destination, value, kind\)/);
  assert.match(app, /createLocalDocumentWriter\(\{[^\n]*onChange: tmSaveState/);
});

test("přepínač sdílení tréninku ukládá pod klíčem, pod kterým se čte", () => {
  const key = app.match(/shareRow\("([a-z]+)", "Trénink"/);
  assert.ok(key, "řádek sdílení tréninku musí existovat");
  const read = app.match(/training: !!share\.([a-z]+)/);
  assert.ok(read, "čtení hodnoty musí existovat");
  assert.equal(key[1], read[1], "zapisuje se pod jiným klíčem, než se čte");
});

test("servisní pracovník neuloží SPA fallback pod adresu souboru", () => {
  assert.match(sw, /function ulozitelne\(res\)/);
  assert.equal([...sw.matchAll(/if \(cacheable\(res\)\) cache\.put/g)].length, 0,
    "cacheFirst musí ukládat přes ulozitelne(), ne cacheable()");
});

test("odkaz otevřený do nového okna nedá cizí stránce ovládání toho našeho", () => {
  // Bez "noopener" dostane otevřená stránka odkaz na okno, ze kterého vzešla,
  // a může ho přesměrovat jinam. Kontrolujeme okolí každého volání, protože
  // argumenty samy obsahují závorky.
  const bad = [];
  let i = -1;
  while ((i = app.indexOf("window.open(", i + 1)) !== -1) {
    const okolí = app.slice(i, i + 260);
    if (!okolí.includes("noopener")) bad.push(app.slice(i, i + 70));
  }
  assert.deepEqual(bad, [], "window.open bez noopener");
});

test("každá místnost ve směrovači je opravdu definovaná", () => {
  // `<PagePraxe />` v klientské aplikaci nikdy neexistovala: vypnutí Mementa
  // ve chvíli, kdy je ta místnost otevřená, shodilo celou aplikaci na prázdno.
  const i = app.indexOf("switch (page) {");
  assert.ok(i > 0, "směrovač místností musí existovat");
  const sw2 = app.slice(i, i + 3000);
  const used = new Set([...sw2.matchAll(/<(Page[A-Za-z0-9_]+)/g)].map((m) => m[1]));
  // Stránka je „definovaná" i tehdy, když přijde z továrny sdíleného jádra —
  // Kompas je jedna implementace pro oba domy, ne dvě funkce v každém souboru.
  const definovana = (n) => new RegExp("function " + n + "\\s*\\(").test(app)
    || new RegExp("(?:const|let)\\s+" + n + "\\s*=\\s*create[A-Za-z]+\\(").test(app)
    || new RegExp("(?:const|let)\\s*\\{[^}]*\\b" + n + "\\b[^}]*\\}\\s*=\\s*create[A-Za-z]+\\(", "s").test(app);
  const missing = [...used].filter((n) => !definovana(n));
  assert.deepEqual(missing, [], "směrovač ukazuje na nedefinované komponenty");
});

test("příloha má kam spadnout, když spojení selže", () => {
  assert.match(app, /async function attDoUloziste\(file, id\)/);
  const i = app.indexOf("async function attDoUloziste");
  const blok = app.slice(i, app.indexOf("async function makeAudioAtt", i));
  assert.match(blok, /prepared = await prepareNewAttachment\(file,/);
  assert.match(blok, /storeAttachment\(\{file:prepared,id,putLocal:\(key,blob\)=>idbPut\(key,blob,namespace\),upload:r2Put,current\}\)/);
  const collector = app.slice(app.indexOf("async function filesToAtts"), app.indexOf("async function resizeImageToBlob"));
  assert.doesNotMatch(collector, /await readFileAsAtt\(f\)\); \} catch \(e\) \{\}/, "selhání se nesmí spolknout");
  assert.match(collector, /catch \(e\) \{[\s\S]*askFn\(mediaPreparationMessage\(e, f\.name, L\), null\)/, "člověk se to musí dozvědět přes sdílenou zprávu");
});

test("sběrač souborů má obě brzdy, které má osobní aplikace", () => {
  const i = app.indexOf("window.tmGcFiles");
  const blok = app.slice(i, i + 2600);
  assert.match(blok, /if \(!stateOk\)/, "nečitelný stav ze serveru musí běh zastavit");
  assert.match(blok, /orphans\.length > Math\.max\(5, Math\.floor\(files\.length \* 0\.3\)\)/, "chybí strop na počet osiřelých");
});

test("offline příloha se pošle nahoru, až bude signál", () => {
  assert.match(app, /window\.tmPrilohyNahoru = async/);
  assert.match(app, /function tmPovysPrilohy/);
  const i = app.indexOf("window.tmPrilohyNahoru = async");
  assert.doesNotMatch(app.slice(i, app.indexOf("window.tmGcFiles", i)), /idbDel\(id\)/);
  assert.match(app, /createMediaRecovery\(\{retry:/);
});

test("selhání odeslání na server se neztratí", () => {
  assert.match(app, /oznamSelhani\(v\)/, "každé selhání se musí ohlásit");
  assert.match(app, /\{syncErr && !conflict && !syncOdlozeno && \(/);
  // 2026-08-30 · „Rozumím" je rozhodnutí: táž příčina proužek znovu nevytáhne.
  assert.match(app, /if \(_druhSelhani\.current !== v\.druh\) setSyncOdlozeno\(false\);/);
  assert.match(app, /setSyncOdlozeno\(false\); _druhSelhani\.current = null;/);
});

// 2026-08-30 · Proužek hlásil čtyři různé příčiny jednou větou a nabízel
// jediné tlačítko „Rozumím" — hlášku odklidilo, práci neodeslalo. Vypršelou
// relaci Accessu fetch neobnoví: jediná cesta ven je načíst stránku znovu.
test("odeslání jde přes jedno místo, které pozná proč selhalo", () => {
  const hola = (app.match(/fetch\("\/api\/state/g) || []).length;
  assert.equal(hola, 0, "všechna volání stavu jdou přes syncFetch");
  assert.match(app, /syncFetch\("\/api\/state\?meta=1"\)/, "kontrola verze čte jen razítko");
  assert.match(app, /import \{[^}]*syncDruh[^}]*\} from "\.\/shared\/product\/sync\.js"/);
  assert.match(app, /await stateTransportFetch\(path/, "state calls use the bounded document transport");
  assert.match(app, /guard\(\); const response = await clientFetch\(url, options\); guard\(\)/, "every document piece verifies the same mounted account before and after its request");
});

test("proužek nabídne cestu ven, ne jen „Rozumím\"", () => {
  assert.match(app, /syncErr\.druh === SYNC_PRIHLASENI && \(/);
  assert.match(app, /window\.location\.reload\(\)/);
  assert.match(app, /syncLzeZkusitZnovu\(syncErr\.druh\)/);
  assert.match(app, /const zkusOdeslat = React\.useCallback/);
});

test("úklid souborů nepovažuje přihlašovací stránku za přečtený stav", () => {
  // `stateOk = true` se dřív nastavilo i na 200 s HTML — tedy „stav přečten"
  // bez jediné reference, a odsud vede cesta k mazání cizích příloh.
  const i = app.indexOf("window.tmGcFiles = async");
  assert.ok(i > 0);
  const blok = app.slice(i, i + 1600);
  assert.match(blok, /sv\.druh === SYNC_OK && sv\.telo && sv\.telo\.doc/);
  assert.equal(/if \(sr\.ok\) \{[^}]*stateOk = true/.test(blok), false);
});

// Audit 2026-08-25: klientská aplikace odesílala celý dokument bez porovnání
// verzí a druhé zařízení o svůj zápis přišlo. Verze se čte před každým
// odesláním, cizí karta i návrat k záložce se poznají, a rozhoduje člověk.
test("odeslání se ptá na verzi serveru a nikdy tiše nepřepisuje", () => {
  assert.match(app, /const _readServer = async \(\) =>/);
  assert.match(app, /if \(s && s\.doc && s\.doc\.coll && s\.ver > baseVersion\) \{ setConflict\(\{ doc: s\.doc, ver: s\.ver \}\); return false; \}/);
  assert.match(app, /const _readVer = async \(\) =>/, "razítko verze se čte levně");
  assert.match(app, /bootstrapSyncDecision\(/);
  assert.match(app, /else if \(decision === "conflict"\)/);
  assert.match(app, /baseVersion: sver/, "bootstrap write must be bound to the fetched generation");
  assert.match(app, /window\.addEventListener\("storage", onStorage\)/);
  assert.match(app, /document\.addEventListener\("visibilitychange", onVis\)/);
  assert.match(app, /if \(conflict\) return; \/\/ čeká rozhodnutí člověka/);
  assert.match(app, /Mezitím psalo jiné zařízení/);
  assert.match(app, /Vzít verzi odtamtud/);
  assert.match(app, /Nechat moji/);
});

test("zmenšení obrázku používá sdílený kompresor a vždy ukončí průběh", () => {
  const i = app.indexOf("function resizeImageToBlob");
  assert.ok(i > 0);
  const blok = app.slice(i, app.indexOf("async function readFileAsAtt", i));
  assert.match(app, /import \{ compressPhoto \} from "\.\/shared\/product\/imageCompression\.js"/);
  assert.match(blok, /await compressPhoto\(file,/);
  assert.match(blok, /\} finally \{\s*tmMediaPreparing\(id, file, scope, \{ action: "end" \}\);/);
  // Runtime URL cleanup on decode, encode and timeout failures lives in the
  // shared image-compression tests, where the actual helper is executed.
});

test("html dokumentu sleduje zvolený jazyk", () => {
  assert.match(app, /document\.documentElement\.lang = lang === "cs"/);
});

test("nasazená verze se člověku nabídne", () => {
  // Instalovaná aplikace jinak drží svůj balík, dokud ji něco nenačte znovu.
  assert.match(app, /function TmNovaVerze\(\)/);
  assert.match(app, /<TmNovaVerze \/>/);
  assert.doesNotMatch(app, /setNova\(true\);[\s\S]{0,80}location\.reload\(\)/, "nesmí načítat samo");
});

// ---- TRAINING SYSTEM V2 · klientská hranice ---------------------------------
test("starý tréninkový model není aktivní cesta produktu", () => {
  for (const key of ["tWo", "tPl", "tLog"]) {
    const re = new RegExp("coll\\." + key + "\\b|addEntry\\(\"" + key + "\"|updateEntry\\(\"" + key + "\"", "g");
    assert.equal((app.match(re) || []).length, 0, `${key} má být mimo produktovou cestu`);
  }
  assert.ok(app.includes("TV.resetTrainingDomain"));
});

test("doručený plán se opravdu čte · půlka roury je horší než žádná", () => {
  assert.match(app, /clientFetch\("\/api\/plan"/, "plán se načítá jen pod ověřeným účtem");
  assert.match(app, /if \(!stateHydrated \|\| member !== true \|\| conflict\) return;/, "delivery waits until private state has been hydrated");
  assert.match(app, /tvSetDelivered|delivered: doc/, "a někam se musí uložit");
});

test("zpětný kanál se opravdu odesílá", () => {
  assert.match(app, /_shareOf/, "snímek pro trenéra musí vzniknout");
  assert.match(app, /share: _shareOf\(c, e\)/, "běžné sdílení zachovává omezený souhrn");
  assert.match(app, /share: preview\?\.snapshot \?\? null, trainingHistory: preview\?\.trainingHistory/, "historie doplňuje stejný souhrn");
  assert.equal((app.match(/\.\.\._shareFields\(/g) || []).length, 2, "obě cesty odeslání ho nesou");
  assert.match(app, /TV\.fulfilmentFrom/);
});

test("klient nemá čím sáhnout na předpis", () => {
  for (const call of ["tvPutTemplate", "tvPutPlan", "tvEditTemplate", "tvEditPlan"]) {
    assert.equal(app.includes(call), false, call);
  }
});

test("čekající odeslání je vidět", () => {
  assert.match(app, /syncPending/, "zapsaná série se nesmí tvářit jako odeslaná");
});

// Rezervační vrstva je v souboru ohraničená; test se musí ptát právě jí,
// jinak by odpovídal za polovinu aplikace a jeho výsledek by nic neznamenal.
const bookingSlice = () => app.slice(app.indexOf("const BKC_API"), app.indexOf("const MODULES = ["));

test("klientská aplikace nemluví s trenérskými cestami", () => {
  const bk = bookingSlice();
  assert.ok(bk.length > 1000, "rezervační vrstva musí ve zdroji být");
  assert.match(bk, /const BKC_API = "\/api\/client"/);
  assert.equal(/["'`]\/api\/booking\//.test(bk), false, "trenérské cesty v klientském sestavení nemají co dělat");
});

test("klient neposílá vlastní identifikátor jako autoritu", () => {
  const bk = bookingSlice();
  assert.equal(/clientId\s*:/.test(bk), false, "identitu odvozuje Worker ze session, ne tělo požadavku");
});

test("rezervace klienta nikdy nekončí jen v prohlížeči", () => {
  const bk = bookingSlice();
  assert.equal(/localStorage/.test(bk), false);
  // offline se dá číst, ne rezervovat — a musí to být napsané, ne doufané
  assert.match(bk, /OFFLINE/);
});

test("klientský Worker nezná trenérskou část rezervačního API", () => {
  const w = readFileSync(join(root, "worker/index.js"), "utf8");
  assert.match(w, /handleClient/);
  assert.equal(/handleCoach/.test(w), false, "trenérské cesty v klientském Workeru neexistují");
});

// Sousední repozitář · při nasazení ho vedle sebe nemá nikdo. Cloudflare
// i čistá místnost staví jeden repozitář sám o sobě, takže se tahle zkouška
// nejdřív zeptá, jestli soused vůbec je — a když není, mlčí.
const SOUSED = join(root, "../tanmay-web");
const sousedJe = existsSync(join(SOUSED, "src/booking/types.js"));

test("rezervační doména je v obou aplikacích tentýž soubor", { skip: sousedJe ? false : "sousední repozitář tu není" }, () => {
  for (const f of ["types.js", "time.js", "slots.js", "credits.js", "status.js", "format.js", "index.js"]) {
    const here = readFileSync(join(root, "src/booking/" + f), "utf8");
    const there = readFileSync(join(SOUSED, "src/booking/" + f), "utf8");
    assert.equal(here, there, f + " se rozešel s trenérskou stranou");
  }
});
test("package.json a package-lock.json se shodují", () => {
  // Cloudflare staví `npm ci`, a to odmítne nainstalovat cokoliv, jakmile se
  // tyhle dva soubory rozejdou. Build umře na instalaci, poslední povedené
  // nasazení zůstane zamrzlé a v telefonu to vypadá, jako by se týdny nic
  // nedělo. Stalo se to dvakrát — `sharp` a `playwright-core` — a pokaždé to
  // stálo celou vlnu práce.
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const lock = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"));
  const koren = lock.packages[""];
  assert.deepEqual(pkg.dependencies || {}, koren.dependencies || {}, "dependencies se rozešly");
  assert.deepEqual(pkg.devDependencies || {}, koren.devDependencies || {}, "devDependencies se rozešly");
  for (const jm of Object.keys({ ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) })) {
    assert.ok(lock.packages["node_modules/" + jm], jm + " není v zámku, `npm ci` by odmítl instalovat");
  }
});

test("nástroje na psaní nejsou v závislostech nasazení", () => {
  // `sharp` kreslí plakáty, `playwright-core` klepe na aplikaci v prohlížeči.
  // Build ani jeden z nich nevolá. V `package.json` by jen prodlužovaly
  // instalaci na Cloudflare a lámaly ji, kdyby se rozešly se zámkem;
  // instalují se na požádání skriptem s `--no-save`.
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const vse = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  for (const jm of ["sharp", "playwright-core", "playwright", "@playwright/test"]) {
    assert.equal(jm in vse, false, jm + " patří za `--no-save`, ne do závislostí");
  }
  assert.match(pkg.scripts["browser:setup"], /--no-save/);
});

test("za číslem nestojí jeden pevný český tvar", () => {
  // 1 trénink, 2 tréninky, 5 tréninků. „{n} {L("tréninků", …)}" umí jen ten třetí;
  // počty proto jdou přes tmPocet. Zlomky jako „3/4 sérií" jsou v pořádku.
  const slova = "zápisků|poznámek|dnů|dní|příloh|slov|znaků|sérií|týdnů|tréninků|kol|cviků|pozic|ásan|kapitol|plánů|souborů";
  const nalezeno = app.match(new RegExp('(?<![/\\w])\\{[^{}\\n]{1,110}\\} \\{L\\("(?:' + slova + ')"', "g")) || [];
  assert.deepEqual(nalezeno, []);
});

test("Nastavení má sedm sekcí v dohodnutém pořadí a každé nastavení jednou", () => {
  // Stejné uspořádání v osobní i klientské aplikaci (2026-12-10). Dřív jedenáct
  // sekcí v různém pořadí a dvě tlačítka pro tutéž textovou zálohu.
  const start = app.lastIndexOf('<CenterSheet title={L("Nastavení", "Settings")}');
  const sheet = app.slice(start, app.indexOf("</CenterSheet>", start));
  const titles = [...sheet.matchAll(/<SetSection title=\{L\("([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(titles, ["Účet", "Vzhled a jazyk", "Stránky a navigace", "Chování", "Kalendář", "Data a zálohy", "O aplikaci"]);
  for (const label of ["Velikost textu", "Kam se otevírá dům", "Přepínání stránek tahem", "Odezva dotykem", "Nechat displej svítit při čtení", "Nechat displej svítit při soustředění", "Kontrola pravopisu při psaní", "Vynulovat praxi", "Průvodce aplikací"]) {
    assert.equal(sheet.split('L("' + label + '"').length - 1, 1, label + " je v Nastavení právě jednou");
  }
  assert.ok(!sheet.includes("Stáhnout textovou zálohu"), "textová záloha má jedno tlačítko, v bloku zálohy");
  assert.match(sheet, /className="tm-settings" style=\{\{ fontFamily: FONT_BODY \}\}/, "obal dává písmo domu všemu uvnitř");
});

test("uložení nahrávky nečeká na pořadí úloh, ale na dokument v zařízení", () => {
  // Kontrola počkala jeden tik (`setTimeout 0`) a zeptala se úložiště dřív, než
  // React přílohu do zápisu připsal. Na iPhonu tak hotová nahrávka pokaždé
  // skončila hláškou „Nahrávka čeká na uložení", i když v zápisu mezitím byla.
  const i = app.indexOf("async function tmPotvrdPrilohu(");
  assert.ok(i > 0, "potvrzení uložení má jedno místo");
  const blok = app.slice(i, app.indexOf("function tmNahravkaHlaska(", i));
  assert.match(blok, /for \(;;\)/, "čeká se na výsledek, ne na jeden tik");
  assert.match(blok, /await TM_LOCAL_WRITER\.settled\(\)/);
  assert.match(blok, /chyba\.kind !== "pending"/, "fronta zápisů není selhání");
  assert.equal([...app.matchAll(/recording-reference-pending/g)].length, 1, "kontrola reference žije jen v tmPotvrdPrilohu");
  assert.doesNotMatch(app, /const saveVoice\b/, "stará kontrola v kartě zápisu se nevrátila");
  assert.equal([...app.matchAll(/createVoiceRecorder\(/g)].length, 1, "rekordér zakládá jen háček useNahravka");
});

test("zvukovou nahrávku nabízí každé psací místo", () => {
  // Uměla ji jen otevřená karta zápisu na telefonu. Dnešní zápis v Deníku,
  // rozepsaná poznámka, psaní na celou stránku, postřehy u pramene ani lišta
  // na počítači ji nenabízely.
  for (const misto of ["attach: attachFiles", "attach: attachToday", "attachToDraft })", "attach: pripoj"]) {
    assert.ok(new RegExp("useNahravka\\(\\{[^\\n]*" + misto.replace(/[()]/g, "\\$&")).test(app), "háček chybí u: " + misto);
  }
  assert.match(app, /useVoiceNote: useNahravka/, "Prameny dostanou háček předaný, jádro ho nezná");
  const i = app.indexOf("function MdToolbar("), md = app.slice(i, app.indexOf("\nfunction ", i + 20));
  assert.match(md, /\{naPrilohu && <button type="button" title=\{L\("Zvuková nahrávka"/, "lišta na počítači má nahrávku");
  assert.match(md, /\{attachmentInputId && <FilePickerLabel inputId=\{attachmentInputId\}/, "lišta na počítači má soubor v příloze");
  assert.match(app, /<MdToolbar exec=\{exec\} imageInputId=\{imageInputId\} attachmentInputId=\{onPasteFiles \? attachmentInputId : undefined\} naPrilohu=\{naPrilohu\}/);
});

test("poznámka na celou stránku nemá u spodní hrany mrtvý pruh", () => {
  // Text končil 64 px + bezpečná zóna nad hranou displeje (na iPhonu 98 px).
  // V tom pruhu se nedalo číst ani začít rolovat.
  const i = app.indexOf("function NahledPoznamky("), blok = app.slice(i, app.indexOf("function NastaveniPoznamky(", i));
  assert.match(blok, /const spodek = stranky \? /, "pevný spodek mají jen stránky");
  assert.match(blok, /bottom: spodek, overflowY: stranky \? "hidden" : "auto"/);
  assert.doesNotMatch(blok, /bottom: "calc\(64px \+ env\(safe-area-inset-bottom\)\)", overflowY/, "plynulý text nekončí 64 px nad hranou");
  assert.match(blok, /className="tm-nahled-rada"/, "rada stojí za textem, ne v pevném pruhu");
});

test("hlídač kurzoru neměří celý odstavec", () => {
  // WebKit sbalenému rozsahu často nedá obdélník. Hlídač pak bral spodek celého
  // odstavce a list s dlouhým odstavcem odjel tak, že řádek s kurzorem zmizel.
  const i = app.indexOf("function PsaciLista("), lista = app.slice(i, i + 5000);
  assert.match(lista, /const r = tmKurzorRect\(s\);\s*if \(!r\) return;/, "bez změřeného kurzoru se neroluje");
  assert.doesNotMatch(lista, /r = uzel\.getBoundingClientRect\(\)/, "obdélník celého bloku není poloha kurzoru");
  assert.match(lista, /!s\.isCollapsed\) return/, "vybraný text si hlídá systém");
  // Zvednutí prstu se může ztratit (tlačítko pod prstem zmizí). Stav „prst je dole"
  // proto musí sám vypršet, jinak by hlídání zůstalo vypnuté do dalšího klepnutí.
  assert.match(lista, /if \(prst && Date\.now\(\) - prst < TM_DOTEK_MS\) return;/, "dotek bez konce po chvíli neplatí");
  assert.doesNotMatch(lista, /addEventListener\("touchend", hlidej|nahoru = [^;]*hlidej\(/, "po zvednutí prstu se nedoroluje · člověk si mohl text odrolovat sám");
  assert.match(app, /function tmKurzorRect\(s\)[\s\S]{0,2600}r\.height <= TM_KURZOR_RADEK \? r : null/);
});

test("číslo položky seznamu se neláme", () => {
  // „10." se do šestnácti pixelů nevešlo a rozpadlo se na „1" a „0." pod sebou.
  assert.match(app, /\.tm-rich \.tm-mk \{[^}]*white-space: nowrap;[^}]*\}/);
  assert.doesNotMatch(app, /\.tm-rich \.tm-mk \{[^}]*(?<![-\w])width: calc\(16px/, "pevná šířka značku lámala");
});

// ── telefon: řádek nahrávky nečeká na „click" · obrázek v editoru drží zarovnání ──
test("řádek „Zvuková nahrávka\" v listu sponky jedná puštěním prstu jako zbytek lišty", () => {
  const i = app.indexOf("function PsaciLista("), j = app.indexOf("function MdToolbar(", i), lista = app.slice(i, j);
  // V aplikaci na ploše iPhonu „click" po klepnutí u otevřené klávesnice nepřišel a řádek neudělal nic.
  assert.match(lista, /<button type="button" \{\.\.\.drz\(\(\) => \{ setSheet\(null\); naPrilohu\("nahravka"\); \}\)\} style=\{radekListu\(false\)\}>/);
  assert.doesNotMatch(lista, /onClick=\{[^}]*naPrilohu\(/, "nahrávku v liště telefonu nesmí spouštět událost click");
});
test("obrázek v editoru nese zarovnání ze značky řádku a umí ho změnit", () => {
  assert.match(app, /function figHtml\(id, w, t, al\) \{/);
  assert.match(app, /inlineImageAlignStyle\(al\)/, "figura se kreslí tam, kam ji značka řadí");
  assert.match(app, /if \(mi\) return figHtml\(mi\[1\], mi\[2\], t, (al|zarov)\);/, "editor značku {^c} u obrázku nezahodí");
  assert.match(app, /act === "left" \|\| act === "center" \|\| act === "right"\) \{ if \(!fig\.getAttribute\("data-img"\) \|\| !alignInlineImage\(fig, act\)\) return; \}/);
  assert.match(app, /const tmFirstImg = [^\n]*\(\?:\\\{\\\^\[crj\]\\\}\)\?!img/, "první obrázek zápisu se najde i zarovnaný");
});
test("lišta obrázku bere klepnutí z ukazatele, ne až z události click", () => {
  assert.match(app, /onPointerUp=\{\(e\) => \{\s*const d = figTap\.current\.down; figTap\.current\.down = null;/);
  assert.match(app, /if \(Date\.now\(\) - figTap\.current\.fired < 800 && tmFigTlacitko\(e\.target\)\) \{ e\.preventDefault\(\); e\.stopPropagation\(\); return; \}/, "jedno klepnutí = jedna akce");
  assert.match(app, /getAttribute\("data-act"\) !== "open" \? b : null/, "otevření nového okna zůstává na události click");
});
