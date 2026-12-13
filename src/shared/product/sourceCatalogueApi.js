// Public metadata for one explicitly requested work. No user-supplied URLs,
// titles, credentials or profile fields go upstream.
const patterns = {
  imdb: /^tt\d{7,10}$/,
  csfd: /^[1-9]\d{0,9}$/,
  goodreads: /^[1-9]\d{0,11}$/,
};
const redirects = new Set([301, 302, 303, 307, 308]);
const goodreadsOrigin = "https://www.goodreads.com";
const csfdOrigin = "https://www.csfd.cz";

function validIsbn(value) {
  if (/^\d{9}[\dX]$/.test(value)) {
    return [...value].reduce((sum, digit, index) => sum + (digit === "X" ? 10 : Number(digit)) * (10 - index), 0) % 11 === 0;
  }
  return /^97[89]\d{10}$/.test(value) &&
    [...value].reduce((sum, digit, index) => sum + Number(digit) * (index % 2 ? 3 : 1), 0) % 10 === 0;
}

function readQuery(request) {
  const params = [...new URL(request.url).searchParams];
  if (params.length !== 1) return null;
  const [kind, value] = params[0];
  if (kind === "isbn") {
    const isbn = value.replace(/[ -]/g, "").toUpperCase();
    return value.length <= 24 && validIsbn(isbn) ? [kind, isbn] : null;
  }
  return Object.hasOwn(patterns, kind) && patterns[kind].test(value) ? [kind, value] : null;
}

function rating(value, max) {
  if (typeof value === "string" && /^\d{1,3}(?:[.,]\d+)?$/.test(value.trim())) value = Number(value.replace(",", "."));
  return Number.isFinite(value) && value >= 0 && value <= max ? value : null;
}

const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", ndash: "–", mdash: "—" };
function plain(value, limit = 320) {
  if (typeof value !== "string") return "";
  const text = value.slice(0, 10000)
    .replace(/&(#x[a-f0-9]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (whole, code) => {
      if (code[0] !== "#") return Object.hasOwn(entities, code) ? entities[code] : whole;
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "";
    })
    .replace(/<[^<>]{1,2048}>/g, " ").replace(/\s+/g, " ").trim();
  if (text.length <= limit) return text;
  const start = text.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/, "");
  const boundary = start.lastIndexOf(" ");
  return (boundary > limit * 0.75 ? start.slice(0, boundary) : start).trimEnd() + "…";
}

function attrs(tag) {
  const result = Object.create(null);
  for (const match of tag.matchAll(/([:\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    result[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4];
  }
  return result;
}

// Only the requested detail page and its canonical slug may be followed.
// An ISBN is resolved once by Goodreads itself and then pinned to that book.
function pageId(url, book) {
  if (url.origin !== (book ? goodreadsOrigin : csfdOrigin) || url.username || url.password) return null;
  const path = book
    ? /^\/book\/show\/([1-9]\d{0,11})(?:[.-][\w%-]+)?\/?$/
    : /^\/film\/([1-9]\d{0,9})(?:-[\w%-]+)?\/(?:prehled\/?)?$/;
  if (/%(?:2f|5c|00)/i.test(url.pathname)) return null;
  return url.pathname.match(path)?.[1] || null;
}

function pageMetadata(html, book, id) {
  const og = Object.create(null);
  for (const [tag] of html.matchAll(/<meta\b[^>]{1,12000}>/gi)) {
    const data = attrs(tag);
    if (data.property?.startsWith("og:") && data.content) og[data.property] = data.content;
  }
  let schema;
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (attrs(match[1]).type !== "application/ld+json") continue;
    try {
      const parsed = JSON.parse(match[2]);
      const rows = Array.isArray(parsed) ? parsed : [parsed, ...(Array.isArray(parsed?.["@graph"]) ? parsed["@graph"] : [])];
      schema = rows.find(row => [row?.["@type"]].flat().includes(book ? "Book" : "Movie"));
      if (schema) break;
    } catch { /* malformed structured data can still have an Open Graph fallback */ }
  }
  for (const link of [og["og:url"], schema?.url]) {
    if (typeof link !== "string") continue;
    const canonical = new URL(link, book ? goodreadsOrigin : csfdOrigin);
    if (pageId(canonical, book) !== id) return null;
  }
  const title = plain(schema?.name || og["og:title"], 240);
  if (!title) return null;
  const aggregate = schema?.aggregateRating;
  const max = book ? 5 : 100;
  const score = aggregate?.bestRating != null && Number(aggregate.bestRating) !== max
    ? null : rating(aggregate?.ratingValue, max);
  if (book) {
    const description = plain(schema?.description || og["og:description"]);
    if (score === null && !description) return null;
    return { id, title, rating: score, description };
  }
  const average = html.match(/\bclass\s*=\s*["'][^"']*\bfilm-rating-average\b[^"']*["'][^>]*>([\s\S]{0,300}?)(?:<\/(?:div|span|strong|b)>|$)/i);
  const percent = plain(average?.[1]).match(/^(\d{1,3}(?:[.,]\d+)?)\s*%/);
  const result = percent ? rating(percent[1], 100) : score;
  return result === null ? null : { id, title, rating: result };
}

// Stop after the public metadata, even if a page includes many user reviews.
async function readBody(response, limit, signal, done) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0, text = "";
  try {
    while (size < limit) {
      if (signal.aborted) throw Error("timeout");
      const { done: end, value } = await reader.read();
      if (end) break;
      text += decoder.decode(value.subarray(0, limit - size), { stream: true });
      size += value.byteLength;
      if (done?.(text)) break;
    }
    return text + decoder.decode();
  } finally { await reader.cancel().catch(() => {}); }
}

async function fetchPage(kind, value, send, signal) {
  const book = kind !== "csfd";
  let id = kind === "isbn" ? null : value;
  let url = new URL(book ? goodreadsOrigin + (id ? "/book/show/" : "/book/isbn/") + value : csfdOrigin + "/film/" + id + "/");
  for (let hop = 0; hop <= 3; hop++) {
    const response = await send(url.href, "text/html");
    if (redirects.has(response.status)) {
      await response.body?.cancel();
      const location = response.headers.get("location");
      if (!location || location.length > 1024) return null;
      const next = new URL(location, url);
      const nextId = pageId(next, book);
      if (!nextId || (id && nextId !== id)) return null;
      id = nextId;
      next.search = next.hash = "";
      url = next;
      continue;
    }
    if (!response.ok || !id) { await response.body?.cancel(); return null; }
    const html = await readBody(response, 768 * 1024, signal,
      book ? body => body.includes("</head>") && body.includes("aggregateRating")
        : body => /film-rating-average[^>]{0,120}>[^<]{0,50}%[^<]{0,50}</i.test(body));
    return pageMetadata(html, book, id);
  }
  return null;
}

async function getMovie(id, json) {
  const row = await json("https://api.imdbapi.dev/titles/" + id);
  if ((row?.id ?? row?.titleId) !== id) return null;
  const title = plain(row.primaryTitle || row.originalTitle || row.title, 240);
  const score = rating(row.rating?.aggregateRating ?? row.rating, 10);
  const description = plain(row.plot);
  return title && (score !== null || description) ? { id, title, rating: score, description } : null;
}

async function relatedId(kind, id, json) {
  const [input, output, target] = kind === "imdb" ? ["P345", "P2529", "csfd"] : ["P2529", "P345", "imdb"];
  const query = 'SELECT DISTINCT ?id WHERE { ?work wdt:' + input + ' "' + id + '" ; wdt:' + output + ' ?id . } LIMIT 2';
  const data = await json("https://query.wikidata.org/sparql?" + new URLSearchParams({ query, format: "json" }));
  const rows = data?.results?.bindings;
  const match = rows?.[0]?.id?.value;
  return Array.isArray(rows) && rows.length === 1 && typeof match === "string" && patterns[target].test(match) ? match : null;
}

export function createSourceCatalogueHandler({
  fetchImpl = globalThis.fetch, now = Date.now, timeout = 8000, ttl = 15 * 60 * 1000,
  maxEntries = 100, rateLimit = 20, rateWindow = 60000,
} = {}) {
  const cache = new Map(), rates = new Map();
  const reply = (data, status = 200, headers = {}) => Response.json(data, {
    status, headers: { "Cache-Control": "private, no-store", ...headers },
  });

  return async (request, { rateKey = "shared" } = {}) => {
    if (request.method !== "GET") return reply({ error: "method-not-allowed" }, 405, { Allow: "GET" });
    const parsed = readQuery(request);
    if (!parsed) return reply({ error: "invalid-catalogue-id" }, 400);
    const [kind, id] = parsed;
    const time = now(), key = kind + ":" + id, hit = cache.get(key);
    if (hit && hit.expires > time) return reply(hit.data);

    const caller = String(rateKey).slice(0, 200);
    const previous = rates.get(caller);
    const rate = previous && time - previous.start < rateWindow ? previous : { start: time, count: 0 };
    if (rate.count >= rateLimit) return reply({ error: "catalogue-rate-limit" }, 429, {
      "Retry-After": String(Math.max(1, Math.ceil((rateWindow - (time - rate.start)) / 1000))),
    });
    rate.count++;
    rates.delete(caller);
    rates.set(caller, rate);
    while (rates.size > 200) rates.delete(rates.keys().next().value);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const signal = controller.signal;
    const send = (url, accept) => fetchImpl(url, {
      signal, redirect: "manual", credentials: "omit", referrerPolicy: "no-referrer",
      headers: { Accept: accept, "User-Agent": "TanmaySourceCatalogue/1.0 (+https://tanmaypractice.com)" },
    });
    const json = async url => {
      const response = await send(url, "application/json");
      if (!response.ok) { await response.body?.cancel(); return null; }
      return JSON.parse(await readBody(response, 128 * 1024, signal));
    };
    const data = {};
    const load = async (provider, sourceId) => {
      if (!sourceId || signal.aborted) return;
      const item = provider === "imdb" ? await getMovie(sourceId, json) : await fetchPage(provider, sourceId, send, signal);
      if (item && !signal.aborted) {
        data[provider === "isbn" ? "goodreads" : provider] = { ...item, fetchedAt: new Date(now()).toISOString() };
      }
    };
    const movie = kind === "imdb" || kind === "csfd";
    try {
      // The two providers are independent. If one fails, return the other.
      const tasks = [load(kind, id)];
      if (movie) tasks.push(relatedId(kind, id, json).then(other => load(kind === "imdb" ? "csfd" : "imdb", other)));
      await Promise.allSettled(tasks);
    } finally { clearTimeout(timer); }

    if (!Object.keys(data).length) return reply({ error: "catalogue-unavailable" }, 503);
    const partial = movie && (!data.imdb || !data.csfd);
    cache.delete(key);
    cache.set(key, { data, expires: now() + (partial ? Math.min(ttl, 60000) : ttl) });
    while (cache.size > Math.max(1, Math.min(500, maxEntries))) cache.delete(cache.keys().next().value);
    return reply(data);
  };
}
