// GENERATED · SHARED PRODUCT CORE — do not edit inside an application repository.
// Canonical source: Work/web-application/Shared/product-core/repo-tests/overlay.test.js
// Change it there, then run `npm run shared:sync` in the outer workspace.
//
// VRSTVENÍ · Escape, zámek stránky, ohrada pro focus, tlačítko zpět.
//
// Tenhle soubor běží v obou aplikacích a ptá se na tutéž implementaci. Každý
// případ je chyba, kterou vrstvení opravdu umí udělat: Escape, který zavře dvě
// patra naráz; zámek stránky, který po zavření zůstane; focus, který skončí na
// začátku dokumentu; tlačítko zpět, které odejde z aplikace místo z listu.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

// ---- nejmenší možný DOM ---------------------------------------------------
// Ne napodobenina prohlížeče. Jen tolik, kolik se modul opravdu ptá.
function makeEl(tag) {
  const el = {
    tagName: (tag || "div").toUpperCase(),
    children: [], parentNode: null, isConnected: true,
    attrs: {}, style: {}, _focus: 0, _listeners: {},
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); },
    removeEventListener(t, fn) { const a = this._listeners[t] || []; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); },
    dispatch(t, e) { for (const fn of (this._listeners[t] || []).slice()) fn(e); },
    focus() { this._focus++; global.document.activeElement = this; },
    getBoundingClientRect() { return { width: 10, height: 10 }; },
    contains(x) { if (x === this) return true; for (const c of this.children) if (c.contains && c.contains(x)) return true; return false; },
    append(c) { c.parentNode = this; this.children.push(c); return c; },
    querySelectorAll(sel) {
      // Stačí "je to tlačítko nebo prvek s tabindex" — přesný selektor
      // prohlížeče tu nesimulujeme, jen jeho výsledek.
      const out = [];
      const walk = (n) => {
        for (const c of n.children) {
          if (c.tagName === "BUTTON" || c.hasAttribute("tabindex")) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    },
    querySelector() { return null; },
  };
  return el;
}

let esc, zamek, focus, hist;

beforeEach(async () => {
  const body = makeEl("body");
  global.document = {
    body,
    documentElement: makeEl("html"),
    activeElement: body,
    querySelector: () => null,
    createElement: makeEl,
  };
  const w = {
    scrollY: 0, pageYOffset: 0,
    _listeners: {},
    addEventListener(t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); },
    removeEventListener(t, fn) { const a = this._listeners[t] || []; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); },
    dispatch(t, e) { for (const fn of (this._listeners[t] || []).slice()) fn(e); },
    scrollTo(x, y) { this.scrollY = y; },
    history: {
      _stack: [{ state: null }],
      state: null,
      pushState(st) { this._stack.push({ state: st }); this.state = st; },
      replaceState(st) { this._stack[this._stack.length - 1] = { state: st }; this.state = st; },
      back() {
        this._stack.pop();
        const top = this._stack[this._stack.length - 1];
        this.state = top ? top.state : null;
        w.dispatch("popstate", { state: this.state });
      },
    },
  };
  global.window = w;
});

const load = async () => {
  // Čerstvý modul pro každý případ · zásobník je záměrně modulový stav.
  const m = await import("../src/shared/ui/overlay.js?" + Math.random());
  return m;
};

// ======================================================================
// ESCAPE
// ======================================================================

test("Escape dostane jen nejvýš položená vrstva", async () => {
  const m = await load();
  const poradi = [];
  const off1 = m.tmEscVrstva(() => poradi.push("spodni"));
  const off2 = m.tmEscVrstva(() => poradi.push("horni"));
  window.dispatch("keydown", { key: "Escape" });
  assert.deepEqual(poradi, ["horni"], "dvě patra naráz se zavřít nesmí");
  off2();
  window.dispatch("keydown", { key: "Escape" });
  assert.deepEqual(poradi, ["horni", "spodni"]);
  off1();
});

test("jiná klávesa nezavírá nic", async () => {
  const m = await load();
  let n = 0;
  const off = m.tmEscVrstva(() => { n++; });
  window.dispatch("keydown", { key: "a" });
  window.dispatch("keydown", { key: "Enter" });
  assert.equal(n, 0);
  off();
});

test("stránka pod překryvem ví, že Escape nepatří jí", async () => {
  const m = await load();
  assert.equal(m.tmEscVolno(), true);
  const off = m.tmEscVrstva(() => {});
  assert.equal(m.tmEscVolno(), false);
  off();
  assert.equal(m.tmEscVolno(), true);
});

test("vrstva odhlášená mimo pořadí nerozbije zásobník", async () => {
  const m = await load();
  const poradi = [];
  const a = m.tmEscVrstva(() => poradi.push("a"));
  const b = m.tmEscVrstva(() => poradi.push("b"));
  const c = m.tmEscVrstva(() => poradi.push("c"));
  b();                                   // prostřední odejde první
  window.dispatch("keydown", { key: "Escape" });
  assert.deepEqual(poradi, ["c"]);
  c();
  window.dispatch("keydown", { key: "Escape" });
  assert.deepEqual(poradi, ["c", "a"]);
  a();
  assert.equal(m.tmVrstevPocet(), 0);
});

// ======================================================================
// ZÁMEK STRÁNKY
// ======================================================================

test("zámek se počítá · list nad listem ho nepustí dřív", async () => {
  const m = await load();
  window.scrollY = 420;
  m.tmZamkniStranku();
  assert.equal(document.body.style.position, "fixed");
  assert.equal(document.body.style.top, "-420px");
  m.tmZamkniStranku();
  m.tmOdemkniStranku();
  assert.equal(document.body.style.position, "fixed", "spodní list ještě stojí");
  m.tmOdemkniStranku();
  assert.equal(document.body.style.position, "", "po poslední vrstvě se zámek pouští");
  assert.equal(document.body.style.overflow, "");
  assert.equal(m.tmZamekPocet(), 0);
});

test("po zavření se stránka vrátí na svou polohu", async () => {
  const m = await load();
  window.scrollY = 1337;
  m.tmZamkniStranku();
  window.scrollY = 0;                    // fixed body · prohlížeč posun ztratí
  m.tmOdemkniStranku();
  assert.equal(window.scrollY, 1337, "skok na začátek stránky je chyba, ne detail");
});

test("root canvas stays shaded until the last nested sheet closes", async () => {
  const m = await load(), root = document.documentElement;
  assert.equal(root.getAttribute("data-tm-scroll-locked"), null);
  m.tmZamkniStranku(); m.tmZamkniStranku();
  assert.equal(root.getAttribute("data-tm-scroll-locked"), "true");
  m.tmOdemkniStranku();
  assert.equal(root.getAttribute("data-tm-scroll-locked"), "true");
  m.tmOdemkniStranku();
  assert.equal(root.getAttribute("data-tm-scroll-locked"), null);
});

test("root lock restores the previous attribute exactly and extra unlock is inert", async () => {
  const m = await load(), root = document.documentElement;
  root.setAttribute("data-tm-scroll-locked", "false");
  m.tmZamkniStranku(); m.tmZamkniStranku(); m.tmOdemkniStranku(); m.tmOdemkniStranku();
  assert.equal(root.getAttribute("data-tm-scroll-locked"), "false");
  root.setAttribute("data-tm-scroll-locked", "external-value");
  m.tmOdemkniStranku();
  assert.equal(root.getAttribute("data-tm-scroll-locked"), "external-value");
  document.body.style.position = "relative";
  m.tmOdemkniStranku();
  assert.equal(document.body.style.position, "relative");
});

test("odemknutí navíc zámek nerozhodí", async () => {
  const m = await load();
  m.tmOdemkniStranku();
  m.tmOdemkniStranku();
  assert.equal(m.tmZamekPocet(), 0);
  m.tmZamkniStranku();
  assert.equal(document.body.style.position, "fixed");
  m.tmOdemkniStranku();
  assert.equal(document.body.style.position, "");
});

// ======================================================================
// LISTOVÁNÍ
// ======================================================================

test("zámek listování je počítadlo, ne vlajka", async () => {
  const m = await load();
  assert.equal(m.tmListovaniSpi(), false);
  m.tmListovaniStuj(); m.tmListovaniStuj();
  m.tmListovaniJdi();
  assert.equal(m.tmListovaniSpi(), true, "náhled nad poznámkou drží zámek dál");
  m.tmListovaniJdi();
  assert.equal(m.tmListovaniSpi(), false);
});

// ======================================================================
// FOCUS
// ======================================================================

test("focus se vrátí tam, odkud vyšel", async () => {
  const m = await load();
  const spoust = makeEl("button");
  document.body.append(spoust);
  spoust.focus();
  const list = makeEl("div");
  const uvnitr = makeEl("button");
  list.append(uvnitr);
  document.body.append(list);
  const off = m.tmChytFocus(list);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(document.activeElement, uvnitr, "focus patří do otevřené vrstvy");
  off();
  assert.equal(document.activeElement, spoust, "po zavření se vrací, ne na začátek dokumentu");
});

test("tabulátor z otevřené vrstvy neuteče", async () => {
  const m = await load();
  const list = makeEl("div");
  const a = makeEl("button"), b = makeEl("button");
  list.append(a); list.append(b);
  document.body.append(list);
  const off = m.tmChytFocus(list);
  await new Promise((r) => setTimeout(r, 60));
  b.focus();
  let branil = false;
  list.dispatch("keydown", { key: "Tab", shiftKey: false, preventDefault: () => { branil = true; } });
  assert.equal(branil, true, "z poslední položky se má skočit na první, ne ven");
  assert.equal(document.activeElement, a);
  a.focus();
  branil = false;
  list.dispatch("keydown", { key: "Tab", shiftKey: true, preventDefault: () => { branil = true; } });
  assert.equal(branil, true);
  assert.equal(document.activeElement, b);
  off();
});

test("prázdná vrstva si focus vezme na sebe", async () => {
  const m = await load();
  const list = makeEl("div");
  document.body.append(list);
  const off = m.tmChytFocus(list);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(document.activeElement, list);
  assert.equal(list.getAttribute("tabindex"), "-1");
  off();
});

// ======================================================================
// TLAČÍTKO ZPĚT
// ======================================================================

test("gesto zpět zavře vrstvu, ne aplikaci", async () => {
  const m = await load();
  let zavreno = 0;
  const off = m.tmHistorieVrstva(() => { zavreno++; });
  assert.equal(m.tmHistoriePocet(), 1);
  window.history.back();
  assert.equal(zavreno, 1, "zpět má spotřebovat vrstva");
  assert.equal(m.tmHistoriePocet(), 0);
  off();
});

test("zavření křížkem si svůj záznam vezme zpátky", async () => {
  const m = await load();
  const hloubka = window.history._stack.length;
  const off = m.tmHistorieVrstva(() => {});
  assert.equal(window.history._stack.length, hloubka + 1);
  off();
  await Promise.resolve();
  assert.equal(window.history._stack.length, hloubka, "jinak by zpět bylo napodruhé mrtvé");
});

test("gesto zpět zavře jen horní vrstvu", async () => {
  const m = await load();
  const poradi = [];
  const offA = m.tmHistorieVrstva(() => poradi.push("a"));
  const offB = m.tmHistorieVrstva(() => poradi.push("b"));
  window.history.back();
  assert.deepEqual(poradi, ["b"]);
  assert.equal(m.tmHistoriePocet(), 1);
  window.history.back();
  assert.deepEqual(poradi, ["b", "a"]);
  offA(); offB();
});


test("replacing an editor with its detail reuses history and survives asynchronous back", async () => {
  const m = await load(), closed = [], pending = [];
  const originalBack = window.history.back.bind(window.history);
  window.history.back = () => pending.push(originalBack);
  const editor = m.tmHistorieVrstva(() => closed.push("editor"));
  const depth = window.history._stack.length;
  editor();
  const detail = m.tmHistorieVrstva(() => closed.push("detail"));
  await Promise.resolve();
  assert.equal(pending.length, 0, "departing editor must not queue a back that closes the detail");
  assert.equal(window.history._stack.length, depth, "replacement must not leave a dead Back entry");
  assert.equal(m.tmHistoriePocet(), 1);
  assert.deepEqual(closed, []);
  window.history.back(); pending.shift()();
  assert.deepEqual(closed, ["detail"], "a real browser Back still closes the replacement");
  detail(); await Promise.resolve();
  assert.equal(pending.length, 0, "gesture dismissal must not trigger another Back");
  assert.equal(window.history._stack.length, depth - 1);
});

test("replacing a nested sheet preserves its parent and closes normally by cross", async () => {
  const m = await load(), closed=[];
  const parent=m.tmHistorieVrstva(()=>closed.push("parent"));
  const editor=m.tmHistorieVrstva(()=>closed.push("editor"));
  editor();
  const detail=m.tmHistorieVrstva(()=>closed.push("detail"));
  await Promise.resolve();
  assert.equal(m.tmHistoriePocet(),2);
  detail(); await Promise.resolve();
  assert.equal(m.tmHistoriePocet(),1);assert.deepEqual(closed,[]);
  window.history.back();assert.deepEqual(closed,["parent"]);
  parent();await Promise.resolve();assert.equal(m.tmHistoriePocet(),0);
});

test("closing waits only for the panel's own exit and cancels its safety timer", async () => {
  const { tmWaitForExit } = await load();
  const panel = makeEl(), nested = makeEl();
  window.getComputedStyle = () => ({ animationName: "tmSheetOut", animationDuration: "0.18s" });
  let calls = 0;
  const stop = tmWaitForExit(panel, () => { calls++; });
  panel.dispatch("animationend", { target: nested, animationName: "tmSheetOut" });
  panel.dispatch("animationcancel", { target: panel, animationName: "tmSheetIn" });
  assert.equal(calls, 0);
  panel.dispatch("animationend", { target: panel, animationName: "tmSheetOut" });
  assert.equal(calls, 1);
  assert.equal(panel._listeners.animationend.length, 0);
  assert.equal(panel._listeners.animationcancel.length, 0);
  stop();
  const abandon = tmWaitForExit(panel, () => { calls++; });
  abandon();
  panel.dispatch("animationend", { target: panel, animationName: "tmSheetOut" });
  assert.equal(calls, 1, "an unmounted or reopened panel must not be closed again");
});

test("exit without motion finishes immediately and a lost end event has a fallback", async () => {
  const { tmWaitForExit } = await load(), panel = makeEl();
  window.getComputedStyle = () => ({ animationName: "none", animationDuration: "0s" });
  let calls = 0;
  tmWaitForExit(panel, () => { calls++; });
  assert.equal(calls, 1);
  window.getComputedStyle = () => ({ animationName: "tmSheetOut", animationDuration: "10ms" });
  const result = await new Promise(resolve => tmWaitForExit(panel, () => resolve("closed")));
  assert.equal(result, "closed");
  assert.equal(panel._listeners.animationend.length, 0);
  assert.equal(panel._listeners.animationcancel.length, 0);
});

test("a cancelled drag springs back, a completed one exits from the finger's position", async () => {
  const { tmDrawerGesture } = await load(), panel = makeEl();
  panel.style.setProperty = (key, value) => { panel.style[key] = value; };
  panel.style.removeProperty = key => { delete panel.style[key]; };
  window.getComputedStyle = () => ({ transform: "none" });
  let calls = 0;
  const grip = tmDrawerGesture(panel, () => { calls++; });
  const touch = y => ({ touches: [{ identifier: 3, clientY: y }] });
  const release = y => ({ touches: [], changedTouches: touch(y).touches });
  grip.start(touch(20)); grip.move(touch(138));
  assert.equal(panel.style.transform, "translateY(118px)");
  grip.reset();
  grip.end(release(138));
  assert.equal(calls, 0);
  assert.equal(panel.style.transform, "translateY(0px)");
  grip.start(touch(20)); grip.move(touch(42)); grip.end(release(44));
  assert.equal(calls, 0);
  grip.start(touch(20)); grip.move(touch(130)); grip.end(release(141));
  assert.equal(calls, 1);
  assert.equal(panel.style.transform, "translateY(121px)");
  assert.equal(panel.style["--tm-drag-y"], "121px");
  grip.end(release(141));
  assert.equal(calls, 1);
});

test("reversing a mobile note follows only its current transform transition", async () => {
  const { tmWaitForExit } = await load(), panel = makeEl();
  window.getComputedStyle = () => ({ animationName: "none", animationDuration: "0s" });
  let calls = 0, end;
  const finished = new Promise(resolve => { end = resolve; });
  panel.getAnimations = () => [
    { transitionProperty: "opacity", effect: { target: panel }, finished: Promise.resolve() },
    { transitionProperty: "transform", effect: { target: panel }, finished },
  ];
  const stop = tmWaitForExit(panel, () => { calls++; });
  stop();
  tmWaitForExit(panel, () => { calls++; });
  await Promise.resolve();
  assert.equal(calls, 0);
  end();
  await finished;
  assert.equal(calls, 1);
});
