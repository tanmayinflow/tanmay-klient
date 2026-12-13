// Public metadata for one explicitly requested work. No user-supplied URLs,
// titles, credentials or profile fields go upstream.
const patterns = {
  imdb: /^tt\d{7,10}$/,
  csfd: /^[1-9]\d{0,9}$/,
  goodreads: /^[1-9]\d{0,11}$/,
};
const redirects = new Set([301, 302, 303, 307, 308]);
const goodreadsOrigin = "https://www.goodreads.com";
const imdbOrigin = "https://www.imdb.com";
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

// Goodreads' Open Graph preview can be just a cover note. Prefer only the
// synopsis inside the book header, never the similarly styled user reviews.
function bookBlurb(html, schema, og) {
  const section = html.search(/class=["'][^"']*\bBookPageMetadataSection__description\b|\bdata-testid=["']description["']/i);
  const header = section < 0 ? "" : html.slice(section, section + 18000).split(/(?:ReviewsSection|CommunityReviews|data-testid=["']review["'])/i)[0];
  const full = header.match(/<span\b[^>]*class=["'][^"']*\bFormatted\b[^"']*["'][^>]*>([\s\S]{1,14000}?)<\/span>/i)?.[1];
  for (const raw of [full, schema?.description, og["og:description"]]) {
    const clean = plain(raw, 6000)
      .replace(/^(?:an?\s+)?alternat(?:e|ive) cover(?:s| edition)?\b[^.?!…]{0,250}[.?!…]+\s*/i, "")
      .replace(/^read [\d,.k]+\s+reviews? from (?:the )?world.s largest community for readers[. …]*/i, "")
      .trim();
    if (!clean || /^alternat(?:e|ive) cover\b/i.test(clean)) continue;
    if (clean.length <= 320) return clean;
    const excerpt = clean.slice(0, 319);
    const stop = Math.max(...[". ", "! ", "? "].map(end => excerpt.lastIndexOf(end)));
    return stop >= 150 ? excerpt.slice(0, stop + 1) : plain(clean);
  }
  return "";
}

function pageMetadata(html, book, id, imdb = false) {
  if (/<title[^>]*>\s*(?:Oh noes!|Access Denied|Just a moment|Making sure you.re not a bot)/i.test(html)) throw Error("not-available");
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
  let edition = "";
  for (const link of [og["og:url"], schema?.url]) {
    if (typeof link !== "string") continue;
    const canonical = new URL(link, imdb ? imdbOrigin : book ? goodreadsOrigin : csfdOrigin);
    if (imdb) {
      if (canonical.origin !== imdbOrigin || canonical.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?title\/(tt\d+)\/?$/i)?.[1] !== id) throw Error("canonical");
    } else if (book) {
      // These are identifiers, never navigation targets. Goodreads publishes
      // locale, slug and work links that aren't valid redirect destinations.
      // Compare only edition identifiers and keep redirect validation strict.
      const linked = canonical.pathname.match(/(?:^|\/)book\/show\/(\d+)(?!\d)/i);
      if (linked && linked[1] !== id) {
        if (!patterns.goodreads.test(linked[1]) || !/^(?:www\.)?goodreads\.com$/.test(canonical.hostname)
          || (edition && edition !== linked[1])) throw Error("edition-mismatch");
        edition = linked[1];
      }
    } else {
      const linked = canonical.pathname.match(/(?:^|\/)film\/(\d+)(?!\d)/i);
      if (linked && linked[1] !== id) throw Error("canonical");
    }
  }
  const heading = html.match(/<h1(?:\s[^>]*)?>([\s\S]{1,900}?)<\/h1>/i)?.[1];
  const title = plain(schema?.name || og["og:title"] || heading || html.match(/<title[^>]*>([^<]{1,512})</i)?.[1], 240);
  if (!title) throw Error("missing-title");
  const aggregate = schema?.aggregateRating;
  const max = book ? 5 : imdb ? 10 : 100;
  const score = aggregate?.bestRating != null && Number(aggregate.bestRating) !== max
    ? null : rating(aggregate?.ratingValue, max);
  if (book) {
    const visible = html.match(/\bclass=["'][^"']*\bRatingStatistics__rating\b[^"']*["'][^>]*>\s*([\d.,]+)\s*</i)?.[1];
    const description = bookBlurb(html, schema, og);
    const result = score ?? rating(visible, 5);
    if (result === null && !description) return null;
    // A work can point at a different edition. This is a candidate, never
    // a verified match. Do not fetch it or bind it until the reader confirms.
    if (edition) return {id:edition, title, rating:result, description, candidateFor:id};
    return {id, title, rating:result, description};
  }
  if (imdb) {
    const description = plain(schema?.description);
    if (score === null && !description) return null;
    return { id, title, rating: score, description };
  }
  if (/anubis-challenge|anubis_version|botstopper|cf-chl-|challenge-platform/i.test(html)) throw Error("not-available");
  const average = html.match(/\bclass\s*=\s*["'][^"']*\bfilm-rating-average\b[^"']*["'][^>]*>([\s\S]{0,380})/i);
  const percent = plain(average?.[1]).match(/^(\d{1,3}(?:[.,]\d+)?)\s*%/);
  const meta = Array.from(html.matchAll(/<meta\b[^>]{1,2048}>/gi), match => attrs(match[0]));
  const micro = key => meta.find(tag => tag.itemprop === key)?.content;
  const itemScore = Number(micro("bestRating")) === 100 ? rating(micro("ratingValue"),100) : null;
  const titleScore = title.match(/\(\d{4}\)\s*(?:[·|\-]\s*)?(\d{1,3})\s*%\s*(?:\||$)/)?.[1];
  const result = percent ? rating(percent[1], 100) : score ?? itemScore ?? rating(titleScore,100);
  if (result === null && !average) throw Error(og["og:title"] || heading ? "no-rating" : "no-preview");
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
      if (!nextId || (id && nextId !== id)) throw Error("redirect");
      id = nextId;
      next.search = next.hash = "";
      url = next;
      continue;
    }
    if (response.status !== 200 || !id) { await response.body?.cancel(); throw Error("http-" + response.status); }
    const html = await readBody(response, (book ? 1024 : 768) * 1024, signal,
      book ? body => /class=["'][^"']*CommunityReviews/i.test(body) ||
        /(?:class=["'][^"']*BookPageMetadataSection__description|data-testid=["']description["'])[\s\S]{0,3500}?<span\b[^>]*\bFormatted\b[^>]*>[\s\S]{1,14000}?<\/span>/i.test(body)
        : body => /film-rating-average[^>]{0,120}>[^<]{0,50}%[^<]{0,50}</i.test(body));
    return pageMetadata(html, book, id);
  }
  return null;
}

// Public preview for this exact title only. Do not follow consent pages,
// redirects or challenges. Keep just the short description and public score.
async function getMovie(id, send, signal) {
  const response = await send(imdbOrigin + "/title/" + id + "/", "text/html");
  if (response.status !== 200) { await response.body?.cancel(); throw Error("http-" + response.status); }
  const html = await readBody(response, 512 * 1024, signal, body => body.includes("</head>"));
  return pageMetadata(html, false, id, true);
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
      // Workerd constructs a new request with no ambient cookies or referrer.
      // Browser-only credentials/referrerPolicy options are unsupported there.
      signal, redirect: "manual",
      headers: { Accept: accept, "User-Agent": "TanmaySourceCatalogue/1.0 (+https://tanmaypractice.com)" },
    });
    const json = async url => {
      const response = await send(url, "application/json");
      if (!response.ok) { await response.body?.cancel(); throw Error("http-" + response.status); }
      return JSON.parse(await readBody(response, 128 * 1024, signal));
    };
    const data = {}, issues = {};
    // Report only a small, fixed set of reason codes to the authenticated
    // caller. Never return a remote body, error message or request URL.
    const reason = error => signal.aborted ? "timeout" :
      /^(?:http-\d{3}|redirect|canonical|missing-title|not-available|edition-mismatch|no-rating|no-preview)$/.test(error?.message) ? error.message :
      error instanceof SyntaxError ? "invalid-format" : "unavailable";
    const load = async (provider, sourceId) => {
      if (!sourceId || signal.aborted) return;
      const key = provider === "isbn" ? "goodreads" : provider;
      try {
        const item = provider === "imdb" ? await getMovie(sourceId, send, signal) : await fetchPage(provider, sourceId, send, signal);
        if (item && !signal.aborted) {
          data[item.candidateFor ? "candidate" : key] = { ...item, fetchedAt: new Date(now()).toISOString() };
        } else issues[key] = signal.aborted ? "timeout" : "missing-data";
      } catch (error) { issues[key] = reason(error); }
    };
    const movie = kind === "imdb" || kind === "csfd";
    try {
      // The two providers are independent. If one fails, return the other.
      const tasks = [load(kind, id)];
      if (movie) tasks.push(relatedId(kind, id, json).then(other => {
        if (!other) { issues.mapping = "no-match"; return; }
        // A verified cross-reference still opens the exact film, even if a
        // catalogue declines the preview. It carries no invented score.
        const paired = kind === "imdb" ? "csfd" : "imdb";
        return load(paired, other).then(() => {
          if (!data[paired] || !data[kind]) data.linked = {[kind]:id, [paired]:other};
        });
      }).catch(error => { issues.mapping = reason(error); }));
      await Promise.allSettled(tasks);
    } finally { clearTimeout(timer); }

    if (!Object.keys(data).length) return reply({ error: "catalogue-unavailable", issues }, 503);
    if (Object.keys(issues).length) data.issues = issues;
    const partial = movie && (!data.imdb || !data.csfd);
    cache.delete(key);
    cache.set(key, { data, expires: now() + (partial ? Math.min(ttl, 60000) : ttl) });
    while (cache.size > Math.max(1, Math.min(500, maxEntries))) cache.delete(cache.keys().next().value);
    return reply(data);
  };
}
