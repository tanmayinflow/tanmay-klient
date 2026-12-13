// An explicit lookup sends the public catalogue ID or the title, never the source's notes or personal rating.
const cinemeta = 'https://v3-cinemeta.strem.io';
const imdbId = /^tt\d{7,10}$/;
const clean = value => String(value ?? '').trim();
export const normalize = value => clean(value).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function safeSourceUrl(raw) {
  try {
    const url = new URL(clean(raw));
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

export function catalogueLink(raw, type) {
  const match = safeSourceUrl(raw);
  if (!match) return null;
  const url = new URL(match);
  if (type === 'Movie' && /^(?:www\.|m\.)?imdb\.com$/.test(url.hostname)) {
    const id = url.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?title\/(tt\d{7,10})(?:\/|$)/i)?.[1];
    if (id) return { id, url: 'https://www.imdb.com/title/' + id + '/' };
  }
  if (type === 'Movie' && /^(?:www\.|m\.)?csfd\.(?:cz|sk)$/.test(url.hostname)) {
    const id = url.pathname.match(/^\/film\/([1-9]\d{0,9})(?:-[^/]+)?(?:\/|$)/i)?.[1];
    if (id) return { csfdId: id, url: 'https://www.csfd.cz/film/' + id + '/' };
  }
  if (type === 'Book' && /^(?:www\.|m\.)?goodreads\.com$/.test(url.hostname)) {
    const book = url.pathname.match(/^\/(?:[a-z]{2}\/)?book\/show\/([1-9]\d{0,11})(?:[.-]([^/]+))?\/?$/i);
    if (book) {
      let slug = '';
      try { slug = decodeURIComponent(book[2] || '').replace(/[-_]+/g, ' '); } catch { /* use the ID */ }
      return { id: book[1], slug, url: 'https://www.goodreads.com/book/show/' + book[1] };
    }
  }
  return null;
}

export function sourceQuery(entry) {
  const raw = clean(entry.title);
  const link = catalogueLink(entry.url, entry.type) || catalogueLink(raw, entry.type);
  const bareId = entry.type === 'Movie' && imdbId.test(raw);
  const title = safeSourceUrl(raw) || bareId ? '' : raw;
  return { id: link?.id || (bareId ? raw : ''), csfdId: link?.csfdId || '', title: (link?.slug || title).slice(0, 250), url: link?.url || '' };
}

export function sourceSearchLink(entry) {
  const { url, id, title, csfdId } = sourceQuery(entry);
  if (csfdId) return { label: 'ČSFD', url };
  return entry.type === 'Movie'
    ? { label: 'IMDb', url: url || (id ? 'https://www.imdb.com/title/' + id + '/' : 'https://www.imdb.com/find/?q=' + encodeURIComponent(title)) }
    : { label: 'Goodreads', url: url || 'https://www.goodreads.com/search?q=' + encodeURIComponent([title, entry.author].filter(Boolean).join(' ')) };
}

export function metadataPatch(entry, result) {
  const patch = { externalMeta: result };
  const titleWasLink = catalogueLink(entry.title, entry.type);
  if (clean(result.title) && (!clean(entry.title) || titleWasLink || (entry.type === 'Movie' && imdbId.test(clean(entry.title))))) {
    patch.title = result.title;
    if (titleWasLink && !clean(entry.url)) patch.url = titleWasLink.url;
  }
  for (const key of ['author', 'year', 'isbn']) if (!clean(entry[key]) && result[key]) patch[key] = result[key];
  if (!entry.icon && safeSourceUrl(result.cover)) patch.icon = result.cover;
  return patch;
}

async function getJson(url, {fetcher = fetch, signal}, timeout = 15000) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort);
  const timer = setTimeout(abort, timeout);
  try {
    const response = await fetcher(url, {signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer'});
    if (response.status === 404) return null;
    if (!response.ok) throw Error('catalogue-unavailable');
    return await response.json();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

function movieResult(row) {
  if (!row || row.type !== 'movie' || !imdbId.test(row.id) || !clean(row.name)) return null;
  const value = Number(row.imdbRating);
  const join = list => Array.isArray(list) ? list.filter(Boolean).join(', ') : clean(list);
  return {
    title: row.name, author: join(row.director), year: clean(row.releaseInfo || row.year).match(/\d{4}/)?.[0] || '',
    description: clean(row.description), genre: join(row.genres || row.genre), duration: clean(row.runtime),
    cover: safeSourceUrl(row.poster), rating: value > 0 && value <= 10 ? value : null, scale: 10,
    provider: 'Cinemeta', url: 'https://www.imdb.com/title/' + row.id + '/', fetchedAt: new Date().toISOString(),
  };
}

export async function resolveMovie(id, options = {}) {
  if (!imdbId.test(id)) return null;
  const data = await getJson(cinemeta + '/meta/movie/' + id + '.json', options);
  return data?.meta?.id === id ? movieResult(data.meta) : null;
}

async function openBooks(params, language, options) {
  const fields = 'key,title,author_name,first_publish_year,isbn,cover_i,ratings_average,ratings_count,id_goodreads';
  const query = new URLSearchParams({...params, fields, limit: '8', lang: language});
  const data = await getJson('https://openlibrary.org/search.json?' + query, options, 6000);
  return (data?.docs || []).filter(book => book.title && /^(?:\/works\/)?OL\d+W$/.test(book.key)).map(book => ({
    title: book.title, author: (book.author_name || []).join(', '), year: clean(book.first_publish_year),
    goodreadsId: (Array.isArray(book.id_goodreads) ? book.id_goodreads : [book.id_goodreads]).map(clean).find(id => /^[1-9]\d{0,11}$/.test(id)) || '',
    isbn: book.isbn?.find(i => /^\d{13}$/.test(i)) || book.isbn?.[0] || '',
    cover: Number.isSafeInteger(book.cover_i) && book.cover_i > 0 ? 'https://covers.openlibrary.org/b/id/' + book.cover_i + '-M.jpg' : '',
    rating: Number.isFinite(book.ratings_average) ? Number(book.ratings_average.toFixed(2)) : null,
    scale: 5, provider: 'Open Library', url: 'https://openlibrary.org/works/' + book.key.split('/').pop(), fetchedAt: new Date().toISOString(),
  }));
}

async function books(query, options) {
  const language = options.language === 'cs' ? 'cs' : 'en';
  try {
    if (query.id) {
      const byId = await openBooks({q: 'id_goodreads:' + query.id}, language, options);
      if (byId.length) return byId.map(book => ({...book, matchedId: true}));
    }
    if (!query.title) return [];
    const byTitle = await openBooks({title: query.title}, language, options);
    if (byTitle.length) return byTitle;
  } catch (error) {
    if (options.signal?.aborted || !query.title) throw error;
  }
  const params = new URLSearchParams({term: query.title, entity: 'ebook', country: language === 'cs' ? 'cz' : 'us', limit: '8'});
  const data = await getJson('https://itunes.apple.com/search?' + params, options);
  return (data?.results || []).filter(book => book.trackName && book.trackId && safeSourceUrl(book.trackViewUrl)).slice(0, 8).map(book => ({
    title: book.trackName, author: clean(book.artistName), year: clean(book.releaseDate).slice(0, 4),
    provider: 'Apple Books', url: safeSourceUrl(book.trackViewUrl), fetchedAt: new Date().toISOString(),
  }));
}

export async function lookupSource(entry, options = {}) {
  const query = sourceQuery(entry);
  if (options.online === false || (!query.id && !query.title)) return [];
  if (entry.type === 'Book') return books(query, options);
  if (entry.type !== 'Movie') return [];
  if (query.id) {
    const result = await resolveMovie(query.id, options);
    return result ? [{...result, matchedId: true}] : [];
  }
  const data = await getJson(cinemeta + '/catalog/movie/top/search=' + encodeURIComponent(query.title) + '.json', options);
  return (data?.metas || []).slice(0, 8).map(row => {
    const result = movieResult(row);
    return result ? {...result, detailId: row.id} : null;
  }).filter(Boolean);
}

export function confidentMatch(entry, results) {
  if (results.length === 1 && results[0].matchedId) return results[0];
  const title = normalize(sourceQuery(entry).title);
  let exact = results.filter(row => title && normalize(row.title) === title);
  if (entry.year) exact = exact.filter(row => row.year === clean(entry.year));
  if (normalize(entry.author)) exact = exact.filter(row => (' ' + normalize(row.author) + ' ').includes(' ' + normalize(entry.author) + ' '));
  return exact.length === 1 ? exact[0] : null;
}
