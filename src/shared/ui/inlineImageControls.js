const imageActions = [
  ["up", "Posunout obrázek nahoru", "Move image up", "M12 19V5m-6 6 6-6 6 6"],
  ["down", "Posunout obrázek dolů", "Move image down", "M12 5v14m-6-6 6 6 6-6"],
  ["minus", "Zmenšit obrázek", "Make image smaller", "M5 12h14"],
  ["plus", "Zvětšit obrázek", "Make image larger", "M5 12h14m-7-7v14"],
  ["left", "Obrázek doleva", "Image to the left", "M4 5v14M8 8h11v8H8z"],
  ["center", "Obrázek na střed", "Image to the centre", "M12 3v3m0 12v3M6 8h12v8H6z"],
  ["right", "Obrázek doprava", "Image to the right", "M20 5v14M5 8h11v8H5z"],
  ["del", "Odebrat obrázek", "Remove image", "M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13m-8 4v5m4-5v5"],
];

// Where the image sits in the line. The note stores it as the same block
// marker a paragraph uses ({^c}, {^r}); left is the default and has no marker.
const imageAligns = { left: "", center: "center", right: "right" };
export const inlineImageAlign = value => (value === "center" || value === "right" ? value : "");
export function inlineImageAlignStyle(value) {
  const al = inlineImageAlign(value);
  return al === "center" ? "margin:10px auto;text-align:center;" : al === "right" ? "margin:10px 0 10px auto;text-align:right;" : "margin:10px 0;";
}
// One place moves a figure: its margins place it, text-align carries the
// choice back into the note text, and the pressed button says where it is.
export function alignInlineImage(figure, action) {
  if (!figure || !(action in imageAligns)) return false;
  const al = imageAligns[action];
  figure.style.textAlign = al;
  figure.style.marginLeft = al ? "auto" : "0";
  figure.style.marginRight = al === "center" ? "auto" : "0";
  figure.querySelectorAll?.(".tm-fig-tools button[data-act]").forEach(button => {
    const act = button.getAttribute("data-act");
    if (act in imageAligns) button.setAttribute("aria-pressed", String(imageAligns[act] === al));
  });
  return true;
}

export function inlineImageToolbarHtml(L, align) {
  const current = inlineImageAlign(align);
  const buttons = imageActions.map(([action, cs, en, path]) => {
    const name = L(cs, en);
    const pressed = action in imageAligns ? ' aria-pressed="' + String(imageAligns[action] === current) + '"' : "";
    return '<button type="button" tabindex="-1" data-act="' + action + '"' + pressed + ' aria-label="' + name + '" title="' + name + '">'
      + '<svg aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="' + path + '"/></svg></button>';
  });
  return '<span class="tm-fig-tools" contenteditable="false" popover="manual" role="group" aria-hidden="true" aria-label="'
    + L("Úpravy obrázku", "Image controls") + '">' + buttons.join("") + '</span>';
}

// Images remain part of the note. Selection of their editing controls is
// transient DOM state and never becomes note content or sync data.
export function attachInlineImageControls(editor, { isLocked = () => false, label = "Edit image" } = {}) {
  if (!editor) return () => {};
  const doc = editor.ownerDocument;
  let held = null, active = null, anchor = null, timer = null, frame = null, released = false;
  const win = doc.defaultView;
  const figureAt = target => target?.closest?.("figure.tm-fig[data-img]");
  const cancelHold = () => { clearTimeout(timer); timer = null; held = null; };
  const hide = () => {
    cancelHold();
    if (active) {
      active.removeAttribute("data-tools-open");
      const tools = active.querySelector(".tm-fig-tools");
      if (tools?.isConnected && tools.hidePopover && tools.matches(":popover-open")) tools.hidePopover();
      tools?.setAttribute("aria-hidden", "true");
      active.querySelectorAll(".tm-fig-tools button").forEach(b => b.tabIndex = -1);
    }
    active = null;
    anchor = null;
  };
  const position = () => {
    if (!active || !anchor) return;
    const tools = active.querySelector(".tm-fig-tools");
    if (!tools || !editor.contains(active)) return hide();
    const rect = active.getBoundingClientRect();
    const vp = win.visualViewport;
    const left = vp?.offsetLeft || 0, top = vp?.offsetTop || 0;
    const width = vp?.width || win.innerWidth, height = vp?.height || win.innerHeight;
    if (rect.bottom <= top || rect.top >= top + height || rect.right <= left || rect.left >= left + width) return hide();
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    tools.style.maxWidth = Math.max(44, width - 16) + "px";
    // The top layer escapes scrolling sheets and the width of a resized photo.
    // Older browsers keep the same controls positioned relative to the figure.
    const floating = typeof tools.showPopover === "function";
    if (floating && !tools.matches(":popover-open")) tools.showPopover();
    const box = tools.getBoundingClientRect();
    const x = clamp(rect.left + anchor.x, left, left + width);
    const y = clamp(rect.top + anchor.y, top, top + height);
    const above = y - box.height - 12;
    const barTop = above >= top + 8 ? above : y + 12;
    tools.style.left = (clamp(x - box.width / 2, left + 8, left + width - box.width - 8) - (floating ? 0 : rect.left)) + "px";
    tools.style.top = (clamp(barTop, top + 8, top + height - box.height - 8) - (floating ? 0 : rect.top)) + "px";
  };
  const schedulePosition = () => {
    if (!active || frame != null) return;
    frame = win.requestAnimationFrame(() => { frame = null; position(); });
  };
  const show = (figure, point) => {
    if (released || isLocked() || !editor.contains(figure)) return;
    hide(); active = figure;
    const rect = figure.getBoundingClientRect();
    anchor = point ? { x: point.x - rect.left, y: point.y - rect.top } : { x: rect.width / 2, y: 0 };
    figure.setAttribute("data-tools-open", "true");
    figure.querySelector(".tm-fig-tools")?.setAttribute("aria-hidden", "false");
    figure.querySelectorAll(".tm-fig-tools button").forEach(b => b.tabIndex = 0);
    position();
  };
  const prepare = () => {
    if (active && !editor.contains(active)) hide();
    editor.querySelectorAll("figure.tm-fig[data-img]").forEach(figure => {
      figure.tabIndex = isLocked() ? -1 : 0;
      figure.setAttribute("role", "group");
      figure.setAttribute("aria-label", label);
      if (figure !== active) {
        figure.removeAttribute("data-tools-open");
        figure.querySelector(".tm-fig-tools")?.setAttribute("aria-hidden", "true");
        figure.querySelectorAll(".tm-fig-tools button").forEach(b => b.tabIndex = -1);
      }
    });
    schedulePosition();
  };
  const down = e => {
    const figure = figureAt(e.target);
    if (active && (!figure || figure !== active)) hide();
    cancelHold();
    if (e.isPrimary === false || e.button > 0 || isLocked() || !figure || !editor.contains(figure) || e.target.closest(".tm-fig-tools")) return;
    held = { figure, x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    timer = setTimeout(() => { if (held) show(held.figure, held); }, 500);
  };
  const move = e => {
    if (held && (e.pointerId !== held.pointerId || Math.hypot(e.clientX - held.x, e.clientY - held.y) > 10)) cancelHold();
  };
  const key = e => {
    const figure = figureAt(e.target);
    if (!figure || !editor.contains(figure)) return;
    if (e.key === "Escape" && active) {
      e.preventDefault(); e.stopPropagation(); hide(); figure.focus();
    } else if ((e.key === "Enter" || e.key === " ") && e.target === figure && !isLocked()) {
      e.preventDefault(); e.stopPropagation(); show(figure); figure.querySelector(".tm-fig-tools button")?.focus();
    }
  };
  const context = e => {
    const figure = figureAt(e.target);
    if (!figure || !editor.contains(figure) || isLocked()) return;
    e.preventDefault(); show(figure, e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : null);
  };
  const blur = e => { if (active && e.relatedTarget && !active.contains(e.relatedTarget)) hide(); };
  const Observer = doc.defaultView.MutationObserver;
  const observer = new Observer(prepare);
  observer.observe(editor, { childList: true, subtree: true });
  prepare();
  doc.addEventListener("pointerdown", down, true);
  doc.addEventListener("pointermove", move, { passive: true });
  doc.addEventListener("pointerup", cancelHold, true);
  doc.addEventListener("pointercancel", cancelHold, true);
  doc.addEventListener("scroll", schedulePosition, true);
  win.addEventListener("resize", schedulePosition);
  win.visualViewport?.addEventListener("resize", schedulePosition);
  win.visualViewport?.addEventListener("scroll", schedulePosition);
  editor.addEventListener("keydown", key, true);
  editor.addEventListener("contextmenu", context);
  editor.addEventListener("focusout", blur);
  return () => {
    released = true; hide(); observer.disconnect();
    doc.removeEventListener("pointerdown", down, true);
    doc.removeEventListener("pointermove", move);
    doc.removeEventListener("pointerup", cancelHold, true);
    doc.removeEventListener("pointercancel", cancelHold, true);
    if (frame != null) win.cancelAnimationFrame(frame);
    doc.removeEventListener("scroll", schedulePosition, true);
    win.removeEventListener("resize", schedulePosition);
    win.visualViewport?.removeEventListener("resize", schedulePosition);
    win.visualViewport?.removeEventListener("scroll", schedulePosition);
    editor.removeEventListener("keydown", key, true);
    editor.removeEventListener("contextmenu", context);
    editor.removeEventListener("focusout", blur);
  };
}
