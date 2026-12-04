// Apply a completed file or text edit to the draft for which it was started.
export function updateWritingDraft(collections, kind, seed, canCreate, patch) {
  const entries = collections[kind] || [];
  const index = entries.findIndex(entry => entry.id === seed.id);
  if (index >= 0) {
    const entry = entries[index];
    if (entry.zamek) return collections;
    const next = entries.slice();
    next[index] = { ...entry, ...patch(entry) };
    return { ...collections, [kind]: next };
  }
  if (!canCreate || collections.trash?.some(item => item.entryKind === kind && item.data?.id === seed.id)) return collections;
  return { ...collections, [kind]: [{ ...seed, ...patch(seed) }, ...entries] };
}
