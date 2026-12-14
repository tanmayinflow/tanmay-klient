// One cache per mounted list. Use IDs and exact note text, since merging
// shared sources can produce a new object for every title on every render.
// Keep derived text only for the current results. Labels, links, authors,
// dates, selection and other live fields are always rendered from the entry.
const body = entry => entry.text;

export function createListPreviewCache(toPlain, firstImage = null) {
  let previous = new Map();
  return function previewItems(entries, view, render, textOf = body) {
    // A source gallery shows cover art. A note gallery uses text only if
    // there is no image. A simple list never needs the body of an entry.
    const gallery = view === "gal" && firstImage !== null;
    if (view !== "cards" && !gallery) {
      previous.clear();
      return entries.map(entry => render(entry, "", null));
    }
    const next = new Map();
    const items = entries.map(entry => {
      const raw = textOf(entry);
      let value = previous.get(entry.id);
      if (!value || value.raw !== raw || value.view !== view) {
        const image = gallery ? firstImage(raw) : null;
        const text = image ? "" : toPlain(raw).split("\n").map(line => line.trim()).filter(Boolean).join(" ");
        value = { raw, view, image, text: gallery ? text.slice(0, 260) : text };
      }
      next.set(entry.id, value);
      return render(entry, value.text, value.image);
    });
    previous = next;
    return items;
  };
}
