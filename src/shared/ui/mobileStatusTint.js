// Keeps the phone's status bar tint in step with what lies under it.
//
// iOS 26 lays its own soft veil over the top of a Home Screen app. It takes
// the colour from a fixed box at the top edge, or else from the page
// background, and ignores theme-color. The page is paper, so the veil was
// paper too and washed out the dark room header.
//
// While that header lies under the status bar this script marks the document.
// The styles in mobile-room-headers.css then give the body and one unpainted
// fixed box the header's colour. Once the header has scrolled away the mark
// is removed and everything is exactly as it was.

export const STATUS_TINT_CLASS = "tm-status-tint";
export const STATUS_TOP_ATTRIBUTE = "data-tm-top";
export const STATUS_FOLLOW_PROPERTY = "--tm-status-follows-header";

// The elements that carry the dark material in mobile-room-headers.css.
export const ROOM_HEADER_SELECTOR = [
  ".tm-page[data-room] .tm-page-title[data-art-room]",
  ".tm-page[data-room] .tm-view > .tm-tap-c + div:has(> [data-guide=\"memento.view\"])",
  ".tm-page[data-room=\"mandala\"] > .tm-view > .tm-tap-c + div",
].join(", ");

// The page's own top padding plus the optional back row above the title.
const HEADER_LEAD = 72;

/**
 * True while the header's solid part still fills most of the status bar.
 * `inset` is the height of the status bar the page runs under (0 when the
 * page starts below it). The dark material reaches from the title up to the
 * top edge, so only a title that starts near that edge counts.
 */
export function headerCoversStatusBar(rect, inset) {
  if (!rect || !(rect.height > 0)) return false;
  const bar = Math.max(0, Number(inset) || 0);
  return rect.top <= bar + HEADER_LEAD && rect.bottom > bar / 2;
}

export function startMobileStatusTint(doc = typeof document === "undefined" ? null : document) {
  const view = doc && doc.defaultView;
  if (!doc || !view || !doc.body || doc.querySelector("." + STATUS_TINT_CLASS)) return () => {};
  const root = doc.documentElement;

  const tint = doc.createElement("div");
  tint.className = STATUS_TINT_CLASS;
  tint.setAttribute("aria-hidden", "true");
  doc.body.appendChild(tint);

  // Measures env(safe-area-inset-top); it has no size of its own to paint.
  const probe = doc.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText = "position:fixed;top:0;left:0;width:0;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none";
  doc.body.appendChild(probe);

  let follows = false;
  let frame = 0;

  const readFollows = () => {
    follows = view.getComputedStyle(root).getPropertyValue(STATUS_FOLLOW_PROPERTY).trim() === "1";
  };
  const update = () => {
    frame = 0;
    let header = false;
    if (follows) {
      const el = doc.querySelector(ROOM_HEADER_SELECTOR);
      header = !!el && headerCoversStatusBar(el.getBoundingClientRect(), probe.offsetHeight);
    }
    if (header) {
      if (root.getAttribute(STATUS_TOP_ATTRIBUTE) !== "header") root.setAttribute(STATUS_TOP_ATTRIBUTE, "header");
    } else if (root.hasAttribute(STATUS_TOP_ATTRIBUTE)) {
      root.removeAttribute(STATUS_TOP_ATTRIBUTE);
    }
  };
  const schedule = () => {
    if (!follows && !root.hasAttribute(STATUS_TOP_ATTRIBUTE)) return;
    if (!frame) frame = view.requestAnimationFrame(update);
  };
  const reconsider = () => { readFollows(); schedule(); };

  // Rooms change without a page load, and the appearance can change at any time.
  const rooms = new view.MutationObserver(schedule);
  rooms.observe(doc.getElementById("root") || doc.body, { childList: true, subtree: true });
  const appearance = new view.MutationObserver(reconsider);
  // A custom look can change the header without changing the preset.
  appearance.observe(root, {
    attributes: true,
    attributeFilter: ["data-appearance", "data-frame-grammar", "data-tm-head", "data-tm-look"],
  });

  doc.addEventListener("scroll", schedule, { capture: true, passive: true });
  view.addEventListener("resize", reconsider, { passive: true });
  view.addEventListener("orientationchange", reconsider, { passive: true });
  view.addEventListener("pageshow", reconsider, { passive: true });
  view.addEventListener("load", reconsider, { passive: true });
  reconsider();

  return () => {
    rooms.disconnect();
    appearance.disconnect();
    doc.removeEventListener("scroll", schedule, { capture: true });
    view.removeEventListener("resize", reconsider);
    view.removeEventListener("orientationchange", reconsider);
    view.removeEventListener("pageshow", reconsider);
    view.removeEventListener("load", reconsider);
    if (frame) view.cancelAnimationFrame(frame);
    root.removeAttribute(STATUS_TOP_ATTRIBUTE);
    tint.remove();
    probe.remove();
  };
}
