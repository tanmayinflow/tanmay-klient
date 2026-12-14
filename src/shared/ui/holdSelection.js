// A held list row selects first. Gallery tiles and standalone draggable rows
// can be moved directly. Standalone rows retain native desktop drag and drop.
// End/cancel listeners live on the window: React may replace the touched row.
export function attachHoldSelection({ root, attr, tabAttr, stateRef = {}, actionsRef, singleRow, mouseAny = false, makeGhost, isHaptics = () => false, onDragging = () => {}, onGesture = () => {} }) {
  const doc = root.ownerDocument, win = doc.defaultView;
  let session = null, ghost = null, suppressed = null, marked = null, frame = null, claimed = false;
  const selector = '[' + attr + ']';
  if (singleRow) {
    actionsRef = { current: {
      label: () => root.getAttribute('aria-label') || root.textContent?.trim().replace(/\s+/g, ' ') || '↕',
      dropRow: (_, over) => singleRow.onOverRef.current?.(over),
    } };
  }
  const disabled = row => row.disabled || row.getAttribute('aria-disabled') === 'true' || row.getAttribute('draggable') === 'false';
  const rowAt = (x, y, sel = selector) => doc.elementFromPoint(x, y)?.closest?.(sel);
  const mark = target => {
    if (marked !== target) marked?.classList.remove('tm-drop');
    marked = target;
    if (marked && !marked.classList.contains('tm-drop')) marked.classList.add('tm-drop');
  };
  const claim = () => { if (!claimed) { claimed = true; doc.body.classList.add('tm-nosel'); onGesture(true); } };
  const point = (event, ending = false) => session?.mouse ? event : Array.from((ending ? event.changedTouches : event.touches) || []).find(touch => touch.identifier === session?.touchId);
  // React can replace a tile while the finger stays down. A removed item must
  // not be filed or reordered, even if a different item now occupies its spot.
  function present(s) {
    if (root.isConnected === false) return false;
    if (singleRow) return !singleRow.disabledRef?.current && !disabled(root) && root.getAttribute(attr) === s.id;
    if (root.contains(s.source) && s.source.getAttribute(attr) === s.id) return true;
    s.source = Array.from(root.querySelectorAll(selector)).find(row => row.getAttribute(attr) === s.id);
    return !!s.source;
  }
  function destination(s, x, y) {
    const hit = doc.elementFromPoint(x, y);
    if (!actionsRef.current.dropRow) {
      const tab = tabAttr && hit?.closest?.('[' + tabAttr + ']');
      const key = tab?.getAttribute(tabAttr);
      if (key != null) return key === 'Vše' ? null : { el: tab, tab: key };
      if (!stateRef.current?.sortManual || s.ids.length !== 1 || !actionsRef.current.reorder) return null;
    }
    const row = hit?.closest?.(selector);
    if (!row) return null;
    if (singleRow ? !root.parentElement || row.parentElement !== root.parentElement || disabled(row) : !root.contains(row)) return null;
    const id = row.getAttribute(attr);
    return id && id !== s.id ? { el: row, row: id } : null;
  }
  // Prefer the list's own scroll port. The image grid uses an enclosing
  // panel or the page. Horizontal scrolling is reserved for the tab strip.
  function edge(s, x, y) {
    const strip = singleRow?.allowSelf ? root.closest('.tm-typerow') || root.parentElement
      : !actionsRef.current.dropRow && tabAttr && doc.querySelector('.tm-typerow');
    if (strip && strip.scrollWidth > strip.clientWidth) {
      const r = strip.getBoundingClientRect();
      if (y >= r.top - 20 && y <= r.bottom + 20) {
        const dir = x > r.right - 52 ? 1 : x < r.left + 52 ? -1 : 0;
        return dir && [strip, 'scrollLeft', dir];
      }
    }
    if (!s.scroller) {
      let parent = singleRow ? root.parentElement : root;
      while (parent && !(parent.scrollHeight > parent.clientHeight && /auto|scroll/.test(win.getComputedStyle(parent).overflowY))) parent = parent.parentElement;
      s.scroller = parent || doc.scrollingElement;
    }
    if (!s.scroller) return;
    const r = s.scroller === doc.scrollingElement ? { top: 0, bottom: win.innerHeight } : s.scroller.getBoundingClientRect();
    const top = Math.max(0, r.top), bottom = Math.min(win.innerHeight, r.bottom);
    const margin = Math.min(46, (bottom - top) / 3);
    if (y < top - 8 || y > bottom + 8 || x < r.left || x > r.right) return;
    const dir = y < top + margin ? -1 : y > bottom - margin ? 1 : 0;
    return dir && [s.scroller, 'scrollTop', dir];
  }
  function draw(time) {
    frame = null;
    const s = session;
    if (!s?.moving) return;
    if (!present(s)) { cancel(); return; }
    const { lastX: x, lastY: y } = s;
    const target = destination(s, x, y);
    const scroll = edge(s, x, y);
    if (ghost) {
      // Preserve the gallery's CSS rotation and each ghost's finger offset.
      if ('translate' in ghost.style) {
        ghost.style.left = ghost.style.top = '0px';
        ghost.style.translate = x + 'px ' + y + 'px';
      } else {
        ghost.style.left = x + 'px'; ghost.style.top = y + 'px';
      }
    }
    mark(target?.el);
    if (scroll && win.requestAnimationFrame) {
      const [node, axis, dir] = scroll, previous = node[axis];
      const ms = time - (s.lastScroll ?? time - 16);
      const delta = dir * Math.max(1, Math.round(Math.min(ms, 32) * 0.45));
      if (node.scrollBy) node.scrollBy({ [axis === 'scrollTop' ? 'top' : 'left']: delta, behavior: 'instant' });
      else node[axis] += delta;
      if (node[axis] !== previous) {
        s.lastScroll = time;
        frame = win.requestAnimationFrame(draw);
        return;
      }
    }
    s.lastScroll = null;
  }
  const multiple = event => { if (event.touches?.length > 1) cancel(); };
  const unbind = () => {
    win.removeEventListener('touchstart', multiple, true);
    win.removeEventListener('touchmove', move, true);
    win.removeEventListener('touchend', end, true);
    win.removeEventListener('touchcancel', cancel, true);
    win.removeEventListener('mousemove', move, true);
    win.removeEventListener('mouseup', end, true);
    win.removeEventListener('pointercancel', cancel, true);
    win.removeEventListener('blur', cancel);
    win.removeEventListener('pagehide', cancel);
    win.removeEventListener('keydown', keydown, true);
    doc.removeEventListener('visibilitychange', visibility);
  };
  const finish = (commit = false, dropPoint) => {
    const done = session;
    if (!done) return;
    // Hit-test the actual release (including one before the next animation frame).
    const target = commit && done.moving && done.mode === 'drag' && dropPoint && present(done)
      ? destination(done, dropPoint.clientX, dropPoint.clientY) : null;
    session = null;
    if (done.timer != null) win.clearTimeout(done.timer);
    if (frame !== null) win.cancelAnimationFrame(frame);
    frame = null;
    unbind(); mark(null);
    if (ghost) { ghost.remove(); ghost = null; }
    if (done.armed) suppressed = { id: done.id, mouse: done.mouse, until: Date.now() + 700 };
    if (claimed) { claimed = false; doc.body.classList.remove('tm-nosel'); onGesture(false); }
    if (done.moving || (done.armed && actionsRef.current.dropRow)) onDragging(null);
    if (target?.tab != null) actionsRef.current.dropTab(done.ids, target.tab);
    else if (target?.row != null) {
      const moveRow = actionsRef.current.dropRow || actionsRef.current.reorder;
      moveRow(done.id, target.row);
    }
  };
  function cancel() { finish(false); }
  function visibility() { if (doc.hidden) cancel(); }
  function keydown(event) { if (event.key === 'Escape' && session) { event.preventDefault(); cancel(); } }
  const arm = (mouseMove = false) => {
    const s = session;
    if (!s || s.armed) return;
    if (!present(s)) { cancel(); return; }
    s.armed = true; claim();
    const current = stateRef.current || {}, selected = current.sel || [];
    s.ids = current.selecting && selected.includes(s.id) ? [...selected] : [s.id];
    s.mode = actionsRef.current.dropRow || mouseMove || (current.selecting && selected.includes(s.id)) ? 'drag' : 'paint';
    if (actionsRef.current.dropRow) onDragging(s.id);
    if (s.mode === 'paint') {
      s.add = true; s.last = s.id;
      if (current.selecting) actionsRef.current.paint(s.id, true);
      else actionsRef.current.enter(s.id);
    }
    try { if (!s.mouse && isHaptics()) win.navigator?.vibrate?.(14); } catch {}
  };
  const bind = () => {
    if (session.mouse) {
      win.addEventListener('mousemove', move, true);
      win.addEventListener('mouseup', end, true);
    } else {
      win.addEventListener('touchstart', multiple, true);
      win.addEventListener('touchmove', move, { capture: true, passive: false });
      win.addEventListener('touchend', end, true);
      win.addEventListener('touchcancel', cancel, true);
    }
    win.addEventListener('pointercancel', cancel, true);
    win.addEventListener('blur', cancel);
    win.addEventListener('pagehide', cancel);
    win.addEventListener('keydown', keydown, true);
    doc.addEventListener('visibilitychange', visibility);
  };
  function start(event) {
    const mouse = !event.touches;
    if (event.touches?.length > 1) { cancel(); return; }
    if (mouse && (event.button !== 0 || event.ctrlKey || event.metaKey)) return;
    // A new physical touch (or a new mouse press after a mouse hold) is a new
    // intent. Compatibility mouse events after touch keep its one-click guard.
    if (!mouse || suppressed?.mouse) suppressed = null;
    if (session) cancel();
    const row = event.target?.closest?.(selector);
    if (!row || !root.contains(row)) return;
    if (singleRow && (row !== root || singleRow.disabledRef?.current || disabled(row))) return;
    if (event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    const ctl = event.target.closest?.('button, a');
    if (singleRow && ctl === row && !singleRow.allowSelf) return;
    if (ctl && ctl !== row && ctl.getAttribute('data-pickmain') == null && row.contains(ctl)) return;
    const p = mouse ? event : event.touches[0];
    if (!p) return;
    const id = row.getAttribute(attr), current = stateRef.current || {};
    session = { id, mouse, touchId: p.identifier, x: p.clientX, y: p.clientY, armed: false, moving: false, timer: null, source: row };
    bind();
    if (current.selecting && event.target.closest?.('.tm-selmark')) {
      session.armed = true; session.mode = 'paint'; session.add = !(current.sel || []).includes(id); session.last = id;
      claim(); actionsRef.current.paint(id, session.add);
    } else session.timer = win.setTimeout(() => arm(), 400);
  }
  function move(event) {
    const s = session;
    if (!s) return;
    if ((!s.mouse && event.touches?.length > 1) || (s.mouse && event.buttons === 0)) { cancel(); return; }
    const p = point(event); if (!p) return;
    const dx = Math.abs(p.clientX - s.x), dy = Math.abs(p.clientY - s.y);
    if (!s.armed) {
      if (dx <= 12 && dy <= 12) return;
      const current = stateRef.current || {};
      const mayDrag = mouseAny || (current.selecting ? (current.sel || []).includes(s.id) : current.sortManual);
      if (!s.mouse || !mayDrag) { cancel(); return; }
      win.clearTimeout(s.timer); arm(true);
      if (!session) return;
    }
    if (event.cancelable) event.preventDefault();
    if (s.mode === 'paint') {
      const row = rowAt(p.clientX, p.clientY), id = row && root.contains(row) && row.getAttribute(attr);
      if (id && id !== s.last) { s.last = id; actionsRef.current.paint(id, s.add); }
      return;
    }
    if (!s.moving && dx <= 8 && dy <= 8) return;
    if (!s.moving) {
      s.moving = true;
      ghost = makeGhost?.(actionsRef.current.label(s.id), s.ids.length, p.clientX, p.clientY);
      if (!actionsRef.current.dropRow) onDragging(s.id);
    }
    s.lastX = p.clientX; s.lastY = p.clientY;
    if (!win.requestAnimationFrame) draw(0);
    else if (frame === null) frame = win.requestAnimationFrame(draw);
  }
  function end(event) {
    if (session?.mouse && (event.changedTouches || event.button !== 0)) return;
    const p = point(event, true);
    if (session && p) finish(true, p);
  }
  function click(event) {
    if (!suppressed) return;
    const row = event.target?.closest?.(selector), same = row?.getAttribute(attr) === suppressed.id;
    if (Date.now() >= suppressed.until) { suppressed = null; return; }
    // Suppress only the synthetic click for this hold. The next note stays tappable.
    // A release can synthesize a click on either tile or their common grid.
    // A keyboard activation has no pointer detail and is a separate intent.
    if (actionsRef.current.dropRow && event.detail === 0 && !event.pointerType) return;
    if (same || actionsRef.current.dropRow) { suppressed = null; event.preventDefault(); event.stopPropagation(); }
  }
  function contextmenu(event) { if (session) event.preventDefault(); }
  function dragstart(event) { if (session) event.preventDefault(); }
  root.addEventListener('touchstart', start, { passive: true });
  if (!singleRow) root.addEventListener('mousedown', start);
  root.addEventListener('click', click, true);
  root.addEventListener('contextmenu', contextmenu);
  root.addEventListener('dragstart', dragstart);
  return () => {
    cancel();
    root.removeEventListener('touchstart', start);
    if (!singleRow) root.removeEventListener('mousedown', start);
    root.removeEventListener('click', click, true);
    root.removeEventListener('contextmenu', contextmenu);
    root.removeEventListener('dragstart', dragstart);
  };
}
