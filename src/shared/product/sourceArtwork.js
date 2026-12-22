import { currentMeta } from './sourceCatalogues.js';
import { SOURCE_COVER_ART, sourceCoverArt } from './sourceCovers.js';

// Use the original genre drawings first. A missing genre should still have
// a recognisable subject, without assigning one to the saved record.
const medium = {
  Movie: '/media/source-covers/film-v3.webp',
  Book: '/media/source-covers/book-v3.webp',
  Podcast: SOURCE_COVER_ART.Interview,
  Article: '/media/source-covers/article-v3.webp',
  Feed: '/media/source-covers/flow-v3.webp',
};
const fold = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\s-]/g, '');
const aliases = new Map(Object.keys(SOURCE_COVER_ART).map(key => [fold(key), key]));
for (const [key, labels] of Object.entries({
  Animation: ['Animace','Animovaný','Animovaný film','Animated','Anime','Animated movie','Animated film'],
  Documentary: ['Dokument','Dokumentární','Dokumentární film'], Biography: ['Biografie','Životopisný','Biographical'],
  Comedy: ['Komedie'], Drama: ['Dramatický'], 'Sci-fi': ['Science fiction','Vědeckofantastický'],
  Interview: ['Rozhovor'], Education: ['Vzdělávání'], Storytelling: ['Vyprávění'],
  'Self-help': ['Seberozvoj'], Psychology: ['Psychologie'], Spirituality: ['Spiritualita'],
  Philosophy: ['Filosofie','Filozofie'], Movement: ['Pohyb'], Novel: ['Román'], Business: ['Byznys'],
  Science: ['Věda'], Poetry: ['Poezie'],
})) for (const label of labels) aliases.set(fold(label), key);

function genre(value) {
  if (typeof value !== 'string') return '';
  for (const label of value.split(/[,;|/]/)) {
    const key = aliases.get(fold(label));
    if (key) return key;
  }
  return '';
}

const movieGenres = new Set(['Animation','Comedy','Thriller','Sci-fi','Drama','Documentary','Biography']);
export function sourceGenre(entry) {
  const saved = genre(entry.category);
  if (entry.type !== 'Movie') return saved;
  // Old imports sometimes left a book category (notably Self-help) on a film.
  if (saved && movieGenres.has(saved)) return saved;
  return genre(currentMeta(entry)?.genre) || saved;
}

export function sourceArtwork(entry) {
  const key = sourceGenre(entry);
  const art = sourceCoverArt(key);
  const fallback = typeof entry.type === 'string' && Object.hasOwn(medium, entry.type) ? medium[entry.type] : null;
  return { art, fallback: fallback !== art ? fallback : null };
}
