import test from "node:test";
import assert from "node:assert/strict";
import { createSourceCatalogueHandler } from "../src/shared/product/sourceCatalogueApi.js";

const request = (query, method = "GET") => new Request("https://app.test/api/source-catalogue?" + query, {
  method, headers: { Authorization: "private-token", Cookie: "private-cookie", "X-Tanmay-Owner": "private-user" },
});
const imdbUrl = "https://www.imdb.com/title/tt0133093/";
const csfdUrl = "https://www.csfd.cz/film/9499/";
const goodreadsUrl = "https://www.goodreads.com/book/show/123";
const imdb = { "@type": "Movie", url: "/title/tt0133093/", name: "The Matrix", aggregateRating: { ratingValue: 8.7, bestRating: 10 }, description: "A &amp; B" };
const csfd = '<meta content="Matrix" property="og:title"><div class="film-rating-average rating-average-red"> 90 % </div>';
const book = { "@type": "Book", name: "My book", aggregateRating: { ratingValue: "4.23", bestRating: 5 }, description: "<b>One</b> &amp; two. " + "abc ".repeat(100) };
const page = row => new Response('<script type="application/ld+json">' + JSON.stringify(row) + '</script>');
const redirect = location => new Response(null, { status: 302, headers: { location } });
const mapping = (...ids) => Response.json({ results: { bindings: ids.map(value => ({ id: { type: "literal", value } })) } });
const now = () => 1700000000000;
const fetchedAt = new Date(now()).toISOString();

test("catalogue rejects unexpected parameters, URLs, duplicates, bad checksums and non-GET before any lookup", async () => {
  let calls = 0;
  const handler = createSourceCatalogueHandler({ fetchImpl: async () => { calls++; } });
  for (const q of ["", "constructor=xyz", "isbn=9780140328720", "isbn=0000000000000", "goodreads=123&imdb=tt0133093",
    "imdb=tt0133093&note=private", "csfd=0", "csfd=1%2F2", "imdb=tt0123", "goodreads=https://evil.test/",
    "imdb=tt0133093&imdb=tt0133093", "title=private", "goodreads=123%0a"]) {
    assert.equal((await handler(request(q))).status, 400, q);
  }
  assert.equal((await handler(request("goodreads=123", "POST"))).status, 405);
  assert.equal(calls, 0);
});

test("a single film ID maps in either direction and sends no application headers upstream", async () => {
  for (const directImdb of [true, false]) {
    const calls = [];
    const handler = createSourceCatalogueHandler({ now, fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (url === imdbUrl) return page(imdb);
      if (url === csfdUrl) return redirect("/film/9499-matrix/prehled/");
      if (url === "https://www.csfd.cz/film/9499-matrix/prehled/") return new Response(csfd);
      return mapping(directImdb ? "9499" : "tt0133093");
    } });
    const res = await handler(request(directImdb ? "imdb=tt0133093" : "csfd=9499"), { rateKey: "private-owner" });
    assert.equal(res.headers.get("Cache-Control"), "private, no-store");
    assert.deepEqual(await res.json(), {
      imdb: { id: "tt0133093", title: "The Matrix", rating: 8.7, description: "A & B", fetchedAt },
      csfd: { id: "9499", title: "Matrix", rating: 90, fetchedAt },
    });
    assert.equal(calls.length, 4);
    for (const { url, options } of calls) {
      assert.deepEqual(Object.keys(options.headers).sort(), ["Accept", "User-Agent"]);
      assert.equal("credentials" in options, false);
      assert.equal("referrerPolicy" in options, false);
      assert.equal(options.redirect, "manual");
      assert.doesNotMatch(JSON.stringify({ url, options }), /private-/);
    }
    const query = new URL(calls.find(c => c.url.startsWith("https://query.wikidata.org/sparql?")).url).searchParams.get("query");
    assert.match(query, directImdb ? /P345 "tt0133093" ; wdt:P2529/ : /P2529 "9499" ; wdt:P345/);
  }
});

test("Goodreads by ID or ISBN resolves only on Goodreads, strips markup and bounds the synopsis", async () => {
  for (const q of ["goodreads=123", "isbn=978-0-14-032872-1", "isbn=0-8044-2957-x"]) {
    const calls = [];
    const handler = createSourceCatalogueHandler({ now, fetchImpl: async url => {
      calls.push(url);
      if (url.includes("/book/isbn/")) return redirect("/book/show/123.My_book?ref=tracking");
      return page(book);
    } });
    const res = await handler(request(q));
    const data = await res.json();
    assert.deepEqual(Object.keys(data), ["goodreads"]);
    assert.equal(data.goodreads.title, "My book");
    assert.equal(data.goodreads.id, "123");
    assert.equal(data.goodreads.rating, 4.23);
    assert.ok(data.goodreads.description.length <= 320);
    assert.match(data.goodreads.description, /^One & two\..*…$/);
    assert.deepEqual(calls, q.startsWith("isbn")
      ? ["https://www.goodreads.com/book/isbn/" + q.slice(5).replace(/-/g, "").toUpperCase(), goodreadsUrl + ".My_book"]
      : [goodreadsUrl]);
  }
});

test("never follows a third-party, insecure, unrelated or different-work redirect or a canonical ID mismatch", async () => {
  for (const target of ["https://evil.test/book/show/123", "http://www.goodreads.com/book/show/123", "/login", "/book/show/1234",
    "/book/show/123.slug%2fother", "https://me@www.goodreads.com/book/show/123", "/book/show/123/reviews"]) {
    const calls = [];
    const handler = createSourceCatalogueHandler({ fetchImpl: async url => { calls.push(url); return redirect(target); } });
    assert.equal((await handler(request("goodreads=123"))).status, 503, target);
    assert.deepEqual(calls, [goodreadsUrl]);
  }
  const bad = createSourceCatalogueHandler({ fetchImpl: async () => page({ ...book, url: goodreadsUrl + "4" }) });
  const answer = await (await bad(request("goodreads=123"))).json();
  assert.equal(answer.goodreads, undefined);
  assert.equal(answer.candidate.id,"1234");
  assert.equal(answer.candidate.candidateFor,"123");
});

test("keeps verified film details when the other source fails or Wikidata has no unambiguous match", async () => {
  for (const crosswalk of [() => mapping("9499", "777"), () => mapping(), () => mapping("../login"),
    () => { throw Error("offline"); }, () => mapping("9499")]) {
    const calls = [];
    const handler = createSourceCatalogueHandler({ fetchImpl: async url => {
      calls.push(url);
      if (url === imdbUrl) return page(imdb);
      if (url === csfdUrl) return new Response("", { status: 403 });
      return crosswalk();
    } });
    const res = await handler(request("imdb=tt0133093"));
    assert.deepEqual(Object.keys(await res.json()).filter(key => key !== "issues" && key !== "linked"), ["imdb"]);
    assert.ok(calls.slice(2).every(url => url === csfdUrl));
  }
  const handler = createSourceCatalogueHandler({ fetchImpl: async url => url === imdbUrl
    ? page({ ...imdb, url: "/title/tt9999999/" }) : url === csfdUrl ? new Response(csfd) : mapping("9499") });
  assert.deepEqual(Object.keys(await (await handler(request("imdb=tt0133093"))).json()).filter(key => key !== "issues" && key !== "linked"), ["csfd"]);
});

test("out of range ratings become null, never converted to other providers' scales", async () => {
  const handler = createSourceCatalogueHandler({ fetchImpl: async () => page({ ...book, aggregateRating: { ratingValue: 9.5 } }) });
  assert.equal((await (await handler(request("goodreads=123"))).json()).goodreads.rating, null);
  const og = createSourceCatalogueHandler({ fetchImpl: async () => new Response('<meta property="og:title" content="Book"><meta property="og:description" content="Short &amp; clear.">') });
  assert.equal((await (await og(request("goodreads=123"))).json()).goodreads.description, "Short & clear.");
});

test("bounded TTL cache and rate limits per caller, with a timeout that preserves independent results", async () => {
  let time = 0, calls = 0;
  const handler = createSourceCatalogueHandler({ now: () => time, maxEntries: 1, ttl: 10, rateLimit: 1, rateWindow: 20,
    fetchImpl: async () => { calls++; return page(book); } });
  const read = (id, rateKey = "a") => handler(request("goodreads=" + id), { rateKey });
  assert.equal((await read(1)).status, 200);
  assert.equal((await read(1)).status, 200);
  assert.equal(calls, 1);
  assert.equal((await read(2)).status, 429);
  assert.equal((await read(2, "b")).status, 200);
  assert.equal((await read(1)).status, 429);
  time = 11;
  assert.equal((await read(2, "b")).status, 429);
  time = 21;
  assert.equal((await read(1)).status, 200);
  const timeout = createSourceCatalogueHandler({ timeout: 20, fetchImpl: async (url, { signal }) => url === imdbUrl
    ? page(imdb) : new Promise((_, reject) => signal.addEventListener("abort", () => reject(Error("aborted")))) });
  assert.deepEqual(Object.keys(await (await timeout(request("imdb=tt0133093"))).json()).filter(key => key !== "issues" && key !== "linked"), ["imdb"]);
});

test("Workers requests use portable options and a failed catalogue never exposes response or exception details", async () => {
  const handler = createSourceCatalogueHandler({ fetchImpl: async (url, opts) => {
    if ("credentials" in opts || "referrerPolicy" in opts) throw Error("Unsupported option");
    if (url === imdbUrl) return new Response("no data", {status:202});
    throw Error("https://example.test/secret");
  } });
  const result = await handler(request("imdb=tt0133093"));
  assert.equal(result.status,503);
  assert.deepEqual(await result.json(),{error:"catalogue-unavailable",issues:{imdb:"http-202",mapping:"unavailable"}});
});

test("edition metadata accepts a localized public link, not a different Goodreads edition", async () => {
  const handler = createSourceCatalogueHandler({fetchImpl:async () => page({...book, url:"https://goodreads.com/en/book/show/123.My.Book"})});
  const data = await (await handler(request("goodreads=123"))).json();
  assert.equal(data.goodreads.rating,4.23);
  const mismatch = createSourceCatalogueHandler({fetchImpl:async () => page({...book, url:"https://goodreads.com/en/book/show/1234.My.Book"})});
  const result = await (await mismatch(request("goodreads=123"))).json();
  assert.equal(result.goodreads,undefined);
  assert.equal(result.candidate.candidateFor,"123");
});

test("a verified pair of links survives a missing preview on both sides without synthetic ratings", async () => {
  const handler = createSourceCatalogueHandler({fetchImpl:async url => url === imdbUrl ? new Response("",{status:202})
    : url === csfdUrl ? new Response("<title>Oh noes!</title>") : mapping("9499")});
  const result = await handler(request("imdb=tt0133093"));
  assert.deepEqual(await result.json(),{linked:{imdb:"tt0133093",csfd:"9499"},issues:{imdb:"http-202",csfd:"not-available"}});
});

test("an explicit percentage can be read from a film header even without social metadata", async () => {
  const handler = createSourceCatalogueHandler({fetchImpl:async url => url === csfdUrl
    ? new Response('<h1>Example</h1><a class="film-rating-average main"><span>89</span> %</a>') : mapping()});
  assert.equal((await (await handler(request("csfd=9499"))).json()).csfd.rating,89);
});

test("a book uses the real synopsis after the head, not a short cover note or a reader review", async () => {
  const head = '<meta property="og:description" content="Alternate covers of this ISBN can be found here, here …">' +
    '<script type="application/ld+json">' + JSON.stringify({...book,description:""}) + '</script></head>';
  const main = '<div class="BookPageMetadataSection__description"><div data-testid="description"><span class="Formatted">' +
    'Alternate covers of this ISBN can be found <a>here</a> and here.<br/><br/>An actual story about a family in the mountains.</span></div></div>';
  const review = '<div class="CommunityReviews"><span class="Formatted">A private review.</span></div>';
  const handler = createSourceCatalogueHandler({fetchImpl:async () => new Response(new ReadableStream({
    start(controller) { for (const part of [head,main,review]) controller.enqueue(new TextEncoder().encode(part));controller.close(); },
  }))});
  assert.equal((await (await handler(request("goodreads=123"))).json()).goodreads.description,"An actual story about a family in the mountains.");
  const noText = createSourceCatalogueHandler({fetchImpl:async () => new Response(head+review)});
  assert.equal((await (await noText(request("goodreads=123"))).json()).goodreads.description,"");
});
