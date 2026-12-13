// Only an existing entry can address a past day. Unimported archive rows
// have no stable journal ID yet and stay readable in the practice accordion.
export function practiceJournalLink(st, date, today, preferredId) {
  if (st.journalAvailable === false || st.caps?.journal === false || !date) return null;
  if (date === today && preferredId == null) return { kind: "today" };
  const entry = (st.coll?.journal || []).find(item =>
    item.date === date && item.id && (preferredId == null || item.id === preferredId));
  return entry ? { kind: "journal", id: entry.id } : null;
}

export function openPracticeJournal(st, go, date, today, preferredId) {
  const target = practiceJournalLink(st, date, today, preferredId);
  if (!target || typeof go !== "function") return false;
  if (target.kind === "journal") {
    if (typeof st.setOpenTarget !== "function") return false;
    st.setOpenTarget(target);
  }
  go("denik");
  return true;
}
