import {
  catalogueLink, confidentMatch, lookupSource, metadataPatch, normalize,
  resolveMovie, sourceQuery, sourceSearchLink,
} from './sourceLookup.js';

export const sites = {
  imdb: { name: 'IMDb', scale: 10, path: 'https://www.imdb.com/title/' },
  csfd: { name: 'ČSFD', scale: 100, path: 'https://www.csfd.cz/film/' },
  goodreads: { name: 'Goodreads', scale: 5, path: 'https://www.goodreads.com/book/show/' },
};
export const siteKeys = type => type === 'Movie' ? ['imdb', 'csfd'] : type === 'Book' ? ['goodreads'] : [];
const validId = (site, id) => (site === 'imdb' ? /^tt\d{7,10}$/ : site === 'csfd' ? /^[1-9]\d{0,9}$/ : /^[1-9]\d{0,11}$/).test(String(id || ''));
export const siteUrl = (site, id) => validId(site, id) ? sites[site].path + id + (site === 'goodreads' ? '' : '/') : '';
export function siteId(site, url) {
  const match = catalogueLink(url, site === 'goodreads' ? 'Book' : 'Movie');
  return (site === 'csfd' ? match?.csfdId : match?.id) || '';
}
export function parseRating(site, value) {
  const input = String(value ?? '').trim().replace(',', '.');
  const raw = site === 'csfd' ? input.replace(/\s*%$/, '') : input.replace(site === 'imdb' ? /\s*\/\s*10$/ : /\s*\/\s*5$/, '');
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(raw)) return null;
  const n = Number(raw);
  return n <= sites[site].scale && (site !== 'csfd' || Number.isInteger(n)) ? n : null;
}

// A changed title, author, edition or catalogue link must not inherit another
// work's ratings. An unrelated streaming link is independent of the catalogues.
export function subject(entry) {
  const {id, csfdId} = sourceQuery(entry);
  return JSON.stringify([entry.type, normalize(entry.title), normalize(entry.author),
    String(entry.year || ''), String(entry.isbn || ''), id, csfdId]);
}
export function currentMeta(entry) {
  const m = entry.externalMeta;
  if (!m || !siteKeys(entry.type).length) return null;
  if (m.subject) return m.subject === subject(entry) ? m : null;
  // Entries saved before per-catalogue metadata existed.
  if ((m.provider === 'Cinemeta') !== (entry.type === 'Movie')) return null;
  const q = sourceQuery(entry);
  if (q.id && entry.type === 'Movie') return siteId('imdb', m.url) === q.id ? m : null;
  if (entry.year && m.year && String(entry.year) !== String(m.year)) return null;
  return m.title && q.title && normalize(m.title) !== normalize(q.title) ? null : m;
}

export function catalogueView(entry) {
  const m = currentMeta(entry);
  const query = sourceQuery(entry);
  const result = {};
  for (const site of siteKeys(entry.type)) {
    const row = m?.catalogues?.[site] || {};
    const id = row.id || (site === 'csfd' ? query.csfdId : query.id) ||
      (site === 'imdb' ? siteId('imdb', m?.url) : site === 'goodreads' ? m?.goodreadsId : '');
    const fallback = site === 'imdb' && m?.provider === 'Cinemeta' && row.rating == null;
    const url = siteUrl(site, id);
    const search = site === 'csfd' ? 'https://www.csfd.cz/hledat/?q=' + encodeURIComponent(query.title)
      : site === 'imdb' ? 'https://www.imdb.com/find/?q=' + encodeURIComponent(query.title)
      : sourceSearchLink(entry).url;
    result[site] = {...row, id: url ? id : '', url: url || search, direct: !!url,
      rating: parseRating(site, fallback ? m.rating : row.rating), viaCinemeta: fallback};
  }
  return result;
}
export function sourceTitleLink(entry) {
  const view = catalogueView(entry);
  const key = siteKeys(entry.type).find(site => view[site].direct);
  return key ? {url: view[key].url, label: sites[key].name} : sourceSearchLink(entry);
}

async function requestDetails(site, id, {signal, fetcher = fetch}) {
  if (signal?.aborted) return {};
  const ctrl = new AbortController();
  const cancel = () => ctrl.abort();
  signal?.addEventListener('abort', cancel);
  const timer = setTimeout(cancel, 12500);
  try {
    const res = await fetcher('/api/source-catalogue?' + site + '=' + encodeURIComponent(id), {
      signal: ctrl.signal, credentials: 'same-origin', referrerPolicy: 'no-referrer', headers: {Accept:'application/json'},
    });
    if (!res.ok) return {};
    const data = await res.json();
    const out = {};
    for (const key of siteKeys(site === 'isbn' || site === 'goodreads' ? 'Book' : 'Movie')) {
      const candidate = key === 'goodreads' && !data?.goodreads && data?.candidate?.title &&
        (site === 'isbn' || data?.candidate?.candidateFor === id);
      const row = candidate ? data.candidate : data?.[key];
      if (!row || !validId(key, row.id) || (!candidate && key === site && String(row.id) !== id)) continue;
      const rating = parseRating(key, row.rating);
      const description = key !== 'csfd' && typeof row.description === 'string' ? row.description.trim().slice(0,320) : '';
      if (rating == null && !description) continue;
      out[candidate ? 'candidate' : key] = {id: String(row.id), title: String(row.title || '').slice(0,250), rating, description, fetchedAt: row.fetchedAt};
    }
    if ((site === 'csfd' || site === 'imdb') && data?.linked?.[site] === id &&
        validId('imdb', data.linked.imdb) && validId('csfd', data.linked.csfd)) {
      for (const key of ['imdb','csfd']) {
        if (!out[key]) out[key] = {id:data.linked[key], linkOnly:true};
      }
    }
    return out;
  } catch { return {}; }
  finally { clearTimeout(timer); signal?.removeEventListener('abort', cancel); }
}

const compatibleTitle = (a,b) => {
  const main = x => normalize(String(x || '').split(/[:(]/)[0]);
  return main(a) && main(a) === main(b);
};

// Only an explicit action enters this function. Public title search stays with
// the existing providers. The app endpoint accepts a single validated ID.
export async function findDetails(entry, options = {}) {
  const {chosen, override, signal, online = true} = options;
  if (!online || signal?.aborted || !siteKeys(entry.type).length) return {};
  const view = catalogueView(entry);
  const movie = entry.type === 'Movie';
  const query = sourceQuery(entry);
  let base = chosen;
  let site = override?.site || (movie ? 'imdb' : 'goodreads');
  let id = override?.id || (!chosen && view[site].id);
  if (!id && !chosen && movie && view.csfd.id) { site = 'csfd'; id = view.csfd.id; }
  let byTitle = false;
  if (!id && !chosen) {
    const isbn = String(entry.isbn || '').replace(/[\s-]/g,'');
    if (!movie && /^(?:\d{9}[\dX]|\d{13})$/.test(isbn)) { site = 'isbn'; id = isbn; }
    else {
      const found = await lookupSource(entry, options);
      if (signal?.aborted) return {};
      base = confidentMatch(entry, found);
      if (!base) return {choices: found};
    }
  }
  if (base) {
    byTitle = true;
    id = movie ? (base.detailId || siteId('imdb', base.url)) : base.goodreadsId;
    if (!movie && !id && base.isbn) { site = 'isbn'; id = base.isbn; }
  }
  if (!id || (site === 'isbn' ? !/^(?:\d{9}[\dX]|\d{13})$/.test(id) : !validId(site, id))) return {base};
  const getBase = async () => {
    if (site === 'imdb') return (await resolveMovie(id, options)) || base;
    if (site === 'goodreads' && !base && !currentMeta(entry)?.provider) {
      // Only accept an Open Library work actually linked to this Goodreads ID.
      const rows = await lookupSource({type:'Book',url:siteUrl(site,id)}, options);
      return rows.length === 1 && rows[0].matchedId ? rows[0] : null;
    }
    return base;
  };
  const [rows, resolved] = await Promise.all([requestDetails(site, id, options), getBase().catch(() => base)]);
  const detail = site === 'csfd' && rows.imdb?.id && !signal?.aborted
    ? await resolveMovie(rows.imdb.id, options).catch(() => null) : resolved;
  if (signal?.aborted) return {};
  if (rows.candidate || ((byTitle || site === 'isbn') && rows.goodreads && (base?.title || query.title)
      && !compatibleTitle(rows.goodreads.title, base?.title || query.title))) {
    // Don't persist an unconfirmed ID as the next automatic match.
    return {base:detail ? {...detail, goodreadsId:''} : undefined, suggestion:rows.candidate || rows.goodreads};
  }
  // An explicitly attached secondary ID can still be refreshed when the
  // cross-reference is unavailable. Never refresh it against a different film.
  if (!override && !byTitle && site === 'imdb' && !rows.csfd && view.csfd.id && view.imdb.id === id) {
    const extra = await requestDetails('csfd', view.csfd.id, options);
    if (extra.csfd && (!extra.imdb || extra.imdb.id === id)) rows.csfd = extra.csfd;
  }
  return {base:detail, rows, requested:site, id};
}

export function detailsPatch(entry, {base, rows = {}, requested, id}) {
  const previous = currentMeta(entry);
  const view = catalogueView(entry);
  const primary = siteKeys(entry.type)[0];
  const nextId = rows[primary]?.id || (requested === primary ? id : '');
  const changed = nextId && view[primary]?.id && nextId !== view[primary].id;
  const old = changed ? null : previous;
  const catalogues = {...old?.catalogues};
  for (const [site, row] of Object.entries(rows)) {
    const saved = catalogues[site];
    const prior = saved?.id && row.id && saved.id !== row.id ? null : saved;
    const keepRating = row.rating == null && prior?.rating != null;
    const keepDescription = !row.description && prior?.description;
    if (row.linkOnly && prior) {
      catalogues[site] = {...prior, id:row.id};
      continue;
    }
    catalogues[site] = {...row, id: row.id || prior?.id || '', title: row.title || prior?.title || '',
      rating: keepRating ? prior.rating : row.rating,
      description: keepDescription ? prior.description : row.description || '',
      ratingAt: keepRating ? prior.ratingAt || prior.fetchedAt : row.fetchedAt,
      descriptionAt: keepDescription ? prior.descriptionAt || prior.fetchedAt : row.fetchedAt,
      manualRating: keepRating ? !!prior.manualRating : !!row.manualRating,
      manualDescription: keepDescription ? !!prior.manualDescription : !!row.manualDescription};
  }
  // Search-only flags aren't part of the persisted metadata.
  const {detailId: _detailId, matchedId: _matchedId, ...fresh} = base || {};
  const metadata = {...old, ...fresh, catalogues};
  if (old?.provider && old.provider === fresh.provider && old.url === fresh.url) {
    for (const key of ['rating','description','duration','genre','isbn','cover']) {
      if ((fresh[key] == null || fresh[key] === '') && old[key] != null) metadata[key] = old[key];
    }
  }
  if (!metadata.title) metadata.title = rows.imdb?.title || rows.goodreads?.title || rows.csfd?.title || '';
  if (requested === 'goodreads' && id) metadata.goodreadsId = id;
  if (requested === 'imdb' && id && !catalogues.imdb && !metadata.url) metadata.url = siteUrl('imdb',id);
  const patch = metadataPatch(entry, metadata);
  metadata.subject = subject({...entry,...patch});
  return patch;
}
