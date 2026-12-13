import { tmPlain } from "../lang/text.js";
import { tmNorm } from "./practice.js";
import { SOURCE_ORIGIN } from "./sources.js";

// Hledáme jen v tom, co člověk vidí v detailu. U sdíleného pramene
// je jeho vlastní poznámka v note, u vlastního v text.
export function sourceSearchText(entry) {
  const shared = entry.origin === SOURCE_ORIGIN.COACH;
  const fields = [entry.author, entry.carry, tmPlain(shared ? entry.note : entry.text)];
  if (shared) fields.push(entry.why, entry.instruction, entry.excerpt);
  return fields.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}

export function sourceSearchFilter(query) {
  const needle = tmNorm(query.trim());
  return entry => tmNorm([entry.title, sourceSearchText(entry)].join(" ")).includes(needle);
}

export function sourceCategories(entries, archived) {
  return Array.from(new Set(entries.filter(entry => !!entry.archive === archived)
    .map(entry => entry.category).filter(Boolean)));
}
