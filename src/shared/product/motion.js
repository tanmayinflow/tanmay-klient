// Reading the current setting at the moment of the gesture also works in
// portals and when the system's accessibility preference changes mid-session.
export function tmMotionMode() {
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return 'off';
  const user = typeof document !== 'undefined' && document.documentElement?.getAttribute?.('data-tm-motion');
  return user === 'off' || user === 'calm' ? user : 'full';
}

export function tmScrollBehavior(smooth = true) {
  return smooth && tmMotionMode() === 'full' ? 'smooth' : 'auto';
}

// A looped mobile dock contains three copies. Pick the closest occurrence,
// then quietly return to the middle copy. Never keep the scroll lock when
// the active page leaves the dock or a finger takes over.
export function centerDock(el, count, index, active, first) {
  active.current = false;
  if (!el || count <= 3 || index < 0 || !el.scrollWidth) return;
  const span = el.scrollWidth / 3;
  const slot = span / count;
  const center = (index + 0.5) * slot - el.clientWidth / 2;
  const turn = Math.max(0, Math.min(2, Math.round((el.scrollLeft - center) / span)));
  const left = Math.max(0, Math.min(el.scrollWidth - el.clientWidth, center + turn * span));
  const behavior = tmScrollBehavior(!first.current);
  first.current = false;
  let timeout;
  const reset = () => {
    clearTimeout(timeout);
    el.removeEventListener('scrollend', finish);
    el.removeEventListener('pointerdown', reset);
    active.current = false;
  };
  function finish() {
    reset();
    if (el.scrollLeft < span * .6) el.scrollLeft += span;
    else if (el.scrollLeft > span * 1.6) el.scrollLeft -= span;
  }
  active.current = true;
  if (behavior === 'auto' || Math.abs(el.scrollLeft - left) < 1) {
    el.scrollLeft = left;
    finish();
    return;
  }
  el.addEventListener('scrollend', finish);
  el.addEventListener('pointerdown', reset, {passive:true});
  timeout = setTimeout(finish, 620);
  el.scrollTo({left, behavior});
  return reset;
}
