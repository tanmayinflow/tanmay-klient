// The atlas and clip guards were reviewed against the original role-local
// catalogue. A later copy pass changes the displayed wording. Only recognize
// a full, exact copy of that second profile, never a partial match by ID.
const copyKeys = new Set(['foc', 'pos', 'exe', 'wat', 'pro', 'displayCz', 'displayEn']);

function same(a, b) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && a.length !== b.length) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b, k) && same(a[k], b[k]));
}

// Build once from the bundled defaults, not from account data. Never use the
// returned row for displayed copy, persistence, prescriptions, or sharing.
export function makeVisualProfile(defaults, review, reviewed = review({ tEx: defaults }).tEx) {
  const profiles = new Map();
  for (const [i, original] of defaults.entries()) {
    const current = reviewed[i];
    if (!original?.id || original.custom || current?.id !== original.id || original === current) continue;
    const keys = new Set([...Object.keys(original), ...Object.keys(current)]);
    // Do not undo a change in equipment, name, or any other identity field.
    if ([...keys].some(k => !copyKeys.has(k) &&
      (Object.hasOwn(original, k) !== Object.hasOwn(current, k) || !same(original[k], current[k])))) continue;
    profiles.set(original.id, { original, current });
  }
  return row => {
    const profile = !row?.custom && profiles.get(row?.id);
    return profile && same(row, profile.current) ? profile.original : row;
  };
}
