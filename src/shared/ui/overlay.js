// GENERATED · SHARED PRODUCT CORE — do not edit inside an application repository.
// Canonical source: Work/web-application/Shared/product-core/ui/overlay.js
// Change it there, then run `npm run shared:sync` in the outer workspace.
// `npm run shared:check` fails the build when a mirror drifts from its hash.

// ----------------------------------------------------------------------
// VRSTVY · Escape, zámek stránky, ohrada pro focus, tlačítko zpět
// ----------------------------------------------------------------------
// Bez DOMu se tenhle soubor neptá na nic, takže se dá spustit v testu.
// Komponenty, které z něj žijí, jsou v ui/overlay.jsx.
import { tmMotionMode } from "../product/motion.js";
import { tmStartLockedViewport } from "./overlayViewport.js";

// The root's own CSS animation owns the close. A cancelled animation and a
// missing animationend (background tab, hidden ancestor) must both release it.
export function tmWaitForExit(node, finish) {
  const style = node && globalThis.window?.getComputedStyle?.(node);
  if (tmMotionMode() === "off") { finish(); return; }
  const duration = parseFloat(style?.animationDuration);
  const name = style?.animationName;
  if (!name || name === "none" || !duration) {
    // Mobile notes can reverse their opening transition. The old transition
    // emits transitioncancel too, so follow only the new transform instance.
    const exit = node?.getAnimations?.().find(a =>
      a.transitionProperty === "transform" && a.effect?.target === node && a.playState !== "finished");
    if (exit) {
      let pending = true;
      const stop = () => { pending = false; clearTimeout(limit); };
      const end = () => { if (pending) { stop(); finish(); } };
      const limit = setTimeout(end, 240);
      exit.finished.then(end, end);
      return stop;
    }
    finish();
    return;
  }
  let waiting = true;
  const cancel = () => {
    waiting = false;
    clearTimeout(timer);
    node.removeEventListener("animationend", done);
    node.removeEventListener("animationcancel", done);
  };
  const done = (event) => {
    if (!waiting || (event && (event.target !== node || event.animationName !== name || event.pseudoElement))) return;
    cancel();
    finish();
  };
  const ms = duration * (style.animationDuration.endsWith("ms") ? 1 : 1000);
  const timer = setTimeout(done, Math.min(300, Math.ceil(ms) + 60));
  node.addEventListener("animationend", done);
  node.addEventListener("animationcancel", done);
  return cancel;
}

// Only the handle owns this gesture. Transform the panel directly while the
// finger is down so children such as training plans do not rerender on drag.
export function tmDrawerGesture(node, close) {
  let drag = null;
  node.style.removeProperty("--tm-drag-y");
  node.style.transform = "";
  node.style.transition = "";
  node.removeAttribute("data-tm-gripped");
  const offset = y => {
    node.style.setProperty("--tm-drag-y", y + "px");
    node.style.transform = "translateY(" + y + "px)";
  };
  const reset = () => {
    if (!drag) return;
    drag = null;
    node.style.transition = tmMotionMode() === "full" ? "transform .18s cubic-bezier(.23,.62,.22,.99)" : "none";
    offset(0);
  };
  const start = event => {
    if (event.touches.length !== 1) return reset();
    const finger = event.touches[0];
    const transform = window.getComputedStyle(node).transform;
    const base = transform && transform !== "none" && typeof DOMMatrixReadOnly === "function"
      ? Math.max(0, new DOMMatrixReadOnly(transform).m42) : 0;
    drag = { id: finger.identifier, origin: finger.clientY, base };
    node.setAttribute("data-tm-gripped", "true");
    node.style.transition = "none";
    offset(base);
  };
  const move = event => {
    if (!drag) return;
    const finger = event.touches[0];
    if (event.touches.length !== 1 || finger.identifier !== drag.id) return reset();
    offset(Math.max(0, drag.base + finger.clientY - drag.origin));
  };
  const end = event => {
    if (!drag) return;
    const finger = event.changedTouches[0];
    if (event.touches.length || !finger || finger.identifier !== drag.id) return reset();
    const distance = finger.clientY - drag.origin;
    if (distance <= 90) return reset();
    offset(drag.base + distance);
    drag = null;
    close();
  };
  return { start, move, end, reset };
}

/* Escape patří vždycky jen nejvýš položené vrstvě. Dokud si každý překryv
   držel vlastní posluchač, jedno klepnutí zavřelo všechny naráz: hledání
   otevřené nad kartou zavřelo i kartu pod sebou a člověk se propadl o dvě
   patra místo jednoho. Vrstvy se proto hlásí do jednoho zásobníku v pořadí,
   v jakém se otevřely, a klávesu dostane jen ta poslední.
   Stránka pod nimi se ptá `tmEscVolno()`: dokud stojí nějaký překryv,
   Escape jí nepatří. */
export const TM_ESC = [];

export function tmEscOdbav(e) {
  if ((e.key || "") !== "Escape") return;
  const v = TM_ESC[TM_ESC.length - 1];
  if (v && v.fn) v.fn(e);
}

export function tmEscVrstva(fn) {
  if (typeof window === "undefined") return () => {};
  if (!TM_ESC.length) window.addEventListener("keydown", tmEscOdbav);
  const v = { fn };
  TM_ESC.push(v);
  return () => {
    const i = TM_ESC.indexOf(v);
    if (i >= 0) TM_ESC.splice(i, 1);
    if (!TM_ESC.length) window.removeEventListener("keydown", tmEscOdbav);
  };
}

export function tmEscVolno() { return TM_ESC.length === 0; }

/* ZÁMEK LISTOVÁNÍ · dokud stojí otevřená poznámka nebo náhled, tah prstem
   do strany nemá přepínat místnosti. Počítadlo, ne vlajka: vrstvy se umí
   překrýt (náhled nad poznámkou) a odečíst se smí až ta poslední. */
let TM_LISTOVANI = 0;
export const tmListovaniStuj = () => { TM_LISTOVANI++; };
export const tmListovaniJdi = () => { TM_LISTOVANI = Math.max(0, TM_LISTOVANI - 1); };
export const tmListovaniSpi = () => TM_LISTOVANI > 0;

/* Zámek stránky pod překryvem. Na iOS `overflow: hidden` nestačí — dotyk
   se protáhne na stránku pod listem, ta se roluje a adresní řádek se hýbe.
   Spolehlivě zabírá jen `position: fixed` s uloženou polohou, kterou je
   pak nutné vrátit přesně, jinak se po zavření listu skočí na začátek.
   Počítadlo je tu kvůli vrstvení: list nad listem nesmí zámek pustit dřív,
   než se zavře i ten spodní. */
export const TM_ZAMEK = { pocet: 0, y: 0, rootAttribute: null };
let stopLockedViewport = null;

export function tmZamkniStranku() {
  if (typeof document === "undefined") return;
  TM_ZAMEK.pocet += 1;
  if (TM_ZAMEK.pocet > 1) return;
  TM_ZAMEK.y = window.scrollY || window.pageYOffset || 0;
  stopLockedViewport = tmStartLockedViewport(window, document);
  const root = document.documentElement;
  if (root) {
    TM_ZAMEK.rootAttribute = root.getAttribute("data-tm-scroll-locked");
    root.setAttribute("data-tm-scroll-locked", "true");
  }
  const b = document.body;
  b.style.overflow = "hidden";
  b.style.position = "fixed";
  b.style.top = -TM_ZAMEK.y + "px";
  b.style.left = "0";
  b.style.right = "0";
  b.style.width = "100%";
}

export function tmOdemkniStranku() {
  if (typeof document === "undefined") return;
  if (TM_ZAMEK.pocet === 0) return;
  TM_ZAMEK.pocet = Math.max(0, TM_ZAMEK.pocet - 1);
  if (TM_ZAMEK.pocet > 0) return;
  const b = document.body;
  b.style.overflow = "";
  b.style.position = "";
  b.style.top = "";
  b.style.left = "";
  b.style.right = "";
  b.style.width = "";
  if (stopLockedViewport) stopLockedViewport();
  stopLockedViewport = null;
  const root = document.documentElement;
  if (root) {
    if (TM_ZAMEK.rootAttribute === null) root.removeAttribute("data-tm-scroll-locked");
    else root.setAttribute("data-tm-scroll-locked", TM_ZAMEK.rootAttribute);
  }
  TM_ZAMEK.rootAttribute = null;
  try { window.scrollTo(0, TM_ZAMEK.y); } catch (e) {}
}

/* Kolik vrstev právě stojí. Test se na to ptá, aby nemusel sahat do pole. */
export function tmVrstevPocet() { return TM_ESC.length; }
export function tmZamekPocet() { return TM_ZAMEK.pocet; }

// ----------------------------------------------------------------------
// OHRADA PRO FOCUS
// ----------------------------------------------------------------------
// Otevřený list je pro klávesnici a odečítač obrazovky celá místnost. Dokud
// stojí, tabulátor z něj nesmí utéct na stránku pod ním — tam se nedá klikat
// a odečítač by četl něco, co člověk nevidí. Po zavření se focus vrací tam,
// odkud vyšel; jinak skočí na začátek dokumentu a orientace je pryč.

const OSTRUZINA = [
  "a[href]", "button:not([disabled])", "input:not([disabled])", "select:not([disabled])",
  "textarea:not([disabled])", "[tabindex]:not([tabindex='-1'])", "[contenteditable='true']",
].join(",");

export function tmFocusovatelne(root) {
  if (!root || !root.querySelectorAll) return [];
  const out = [];
  for (const el of root.querySelectorAll(OSTRUZINA)) {
    if (el.hasAttribute("disabled")) continue;
    if (el.getAttribute("aria-hidden") === "true") continue;
    const r = el.getBoundingClientRect ? el.getBoundingClientRect() : { width: 1, height: 1 };
    if (r.width === 0 && r.height === 0) continue;
    out.push(el);
  }
  return out;
}

/**
 * Zavře focus do prvku a po skončení ho vrátí.
 * Vrací funkci na uklizení. Bez DOMu nedělá nic.
 */
export function tmChytFocus(el, opts) {
  if (typeof document === "undefined" || !el) return () => {};
  const o = opts || {};
  const kam = document.activeElement;
  const naKlavesu = (e) => {
    if ((e.key || "") !== "Tab") return;
    const list = tmFocusovatelne(el);
    if (!list.length) { e.preventDefault(); if (el.focus) el.focus(); return; }
    const prvni = list[0], posledni = list[list.length - 1];
    const kdo = document.activeElement;
    if (e.shiftKey) {
      if (kdo === prvni || !el.contains(kdo)) { e.preventDefault(); posledni.focus(); }
    } else if (kdo === posledni || !el.contains(kdo)) {
      e.preventDefault(); prvni.focus();
    }
  };
  el.addEventListener("keydown", naKlavesu);
  // Focus se nedává hned: vstupní animace ještě běží a prohlížeč by při
  // focusu doprostřed listu odroloval stránku pod ním.
  const h = setTimeout(() => {
    if (!el.isConnected) return;
    if (el.contains(document.activeElement) && document.activeElement !== document.body) return;
    const list = tmFocusovatelne(el);
    const cil = o.prvni === false ? el : (list[0] || el);
    if (cil === el && !el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
    try { cil.focus({ preventScroll: true }); } catch (e) { try { cil.focus(); } catch (e2) {} }
  }, 30);
  return () => {
    clearTimeout(h);
    el.removeEventListener("keydown", naKlavesu);
    if (o.vratit === false) return;
    try {
      if (kam && kam.isConnected && kam.focus) kam.focus({ preventScroll: true });
    } catch (e) {}
  };
}

// ----------------------------------------------------------------------
// TLAČÍTKO ZPĚT
// ----------------------------------------------------------------------
// Na telefonu je gesto zpět to první, co člověk zkusí, když chce zavřít
// list — a dosud odešel z celé aplikace. Otevřená vrstva si proto přidá
// jeden záznam do historie a gesto ho spotřebuje.
//
// Účtování je jmenovité, ne počítané: každá vrstva zná svůj klíč a odchází
// jen tehdy, když ten klíč v historii ještě stojí. Vrstva zavřená křížkem
// svůj záznam vrátí sama, vrstva zavřená gestem už nic nevrací.

let TM_HIST_ID = 0;
const TM_HIST = [];

function tmHistPop(e) {
  const stav = (e && e.state) || null;
  // Zavíráme všechny vrstvy, které v novém stavu už nejsou.
  const zivy = stav && stav.tmOverlay ? stav.tmOverlay : null;
  for (let i = TM_HIST.length - 1; i >= 0; i--) {
    if (TM_HIST[i].klic === zivy) break;
    const v = TM_HIST.pop();
    v.zvenku = true;
    try { v.close(); } catch (err) {}
  }
  if (!TM_HIST.length) window.removeEventListener("popstate", tmHistPop);
}

/** Zaregistruje vrstvu do historie. Vrací funkci na odhlášení. */
export function tmHistorieVrstva(close) {
  if (typeof window === "undefined" || !window.history || !window.history.pushState) return () => {};
  const klic = "tm-" + (++TM_HIST_ID);
  const pod = TM_HIST.length ? TM_HIST[TM_HIST.length - 1].klic : null;
  const v = { klic, close, zvenku: false, pod };
  if (!TM_HIST.length) window.addEventListener("popstate", tmHistPop);
  // React may replace one sheet with another in the same commit. Reuse the
  // departing sheet's history entry before its deferred cleanup can go back.
  const stale = window.history.state?.tmOverlay && !TM_HIST.some(x => x.klic === window.history.state.tmOverlay);
  TM_HIST.push(v);
  try {
    const state = { tmOverlay: klic, tmPod: pod };
    if (stale && window.history.replaceState) window.history.replaceState(state, "");
    else window.history.pushState(state, "");
  } catch (e) {}
  return () => {
    const i = TM_HIST.indexOf(v);
    if (i < 0) return;
    TM_HIST.splice(i, 1);
    if (!TM_HIST.length) window.removeEventListener("popstate", tmHistPop);
    // Vrstvu zavřel křížek nebo Escape · svůj záznam si vezme zpátky.
    // Vrstvu zavřelo gesto · záznam je pryč a sahat na historii by
    // odneslo o krok navíc.
    if (v.zvenku) return;
    // Let the rest of this commit mount a replacement. A synchronous back()
    // completes asynchronously in browsers and would close that new sheet.
    queueMicrotask(() => {
      try {
        const st = window.history.state;
        if (st && st.tmOverlay === klic) window.history.back();
      } catch (e) {}
    });
  };
}

export function tmHistoriePocet() { return TM_HIST.length; }

/**
 * Nahoru. Když je pod otevřeným listem stránka zamčená, rolovat nejde a při
 * odemčení by se vrátila stará poloha — nová místnost by se otevřela v půlce.
 * Přání „nahoru" proto zapisujeme rovnou do zámku.
 */
export function tmToTop(smooth) {
  if (typeof window === "undefined") return;
  if (TM_ZAMEK.pocet > 0) {
    TM_ZAMEK.y = 0;
    try { document.body.style.top = "0px"; } catch (e) {}
    return;
  }
  try { window.scrollTo({ top: 0, behavior: smooth && tmMotionMode() === "full" ? "smooth" : "auto" }); } catch (e) { window.scrollTo(0, 0); }
}
