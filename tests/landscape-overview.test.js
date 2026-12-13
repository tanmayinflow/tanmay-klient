import { test } from "node:test";
import assert from "node:assert/strict";
import { changeAreaRating, saveAreaReview } from "../src/shared/product/areaReviews.js";
import { landscapeOverview } from "../src/shared/product/landscapeOverview.js";

const areas = [{ name: "Rest and play" }, { name: "Art" }];
const week = "2027-01-11";
const overview = (coll, span = 4) => landscapeOverview({ areas, coll, week, span });

test("the selected Monday ends each window and missing reviews remain gaps", () => {
  const coll = { areaVlq: { Art: { dulezitost: 4, zit: 5 } }, areaMonths: { Art: { I: 10 } } };
  assert.deepEqual(overview(coll).weeks, ["2026-12-21", "2026-12-28", "2027-01-04", week]);
  for (const span of [4, 13, 52]) {
    const { weeks, rows } = overview(coll, span);
    assert.equal(weeks.length, span);
    assert.equal(weeks.at(-1), week);
    assert.equal(new Set(weeks).size, span);
    assert.ok(weeks.every(date => new Date(date).getUTCDay() === 1));
    assert.deepEqual(rows.map(row => row.name), ["Rest and play", "Art"]);
    for (const row of rows) {
      assert.deepEqual(row.points.map(p => p.week), weeks);
      assert.equal(row.count, 0);
      assert.equal(row.mean, null);
      assert.deepEqual(row.points.at(-1), { week, score: null, choice: null, importance: null, focus: false });
    }
  }
});

test("a withdrawal excludes both ratings and the preference, preserving the independent weekly focus", () => {
  const { weeks } = overview({});
  let coll = { compassWeeks: {
    [weeks[1]]: { area: "Art", step: "private step" },
    [weeks[2]]: { area: "Rest and play" },
    [week]: { area: "Hidden" },
  }};
  for (const [i, spaceNext] of ["less", "more", "same", "more"].entries()) {
    coll = saveAreaReview(coll, "Art", weeks[i], {
      dulezitost: 5, zit: i + 1, spaceNext, reflection: "private reflection",
    }, i + 1);
  }
  const original = coll.areaVlq.Art.weeks[weeks[1]];
  const changed = changeAreaRating(coll, "Art", weeks[1], original, 20, true);
  const before = JSON.stringify(changed);
  const [rest, art] = overview(changed).rows;
  assert.equal(rest.count, 0);
  assert.equal(rest.focus, 1);
  assert.equal(art.count, 3);
  assert.equal(art.mean, 8 / 3);
  assert.deepEqual([art.more, art.less, art.same, art.focus], [1, 1, 1, 1]);
  assert.deepEqual(art.points[1], { week: weeks[1], score: null, choice: null, importance: null, focus: true });
  assert.deepEqual(art.points[2], { week: weeks[2], score: 3, choice: "same", importance: 5, focus: false });
  assert.equal(JSON.stringify(changed), before);
  assert.doesNotMatch(JSON.stringify(overview(changed)), /private|Hidden/);
  assert.equal(overview(coll).rows[1].more, 2);
});

test("invalid scores and out-of-range weeks never contribute, absent preferences do not imply same", () => {
  const good = { reviewedAt: 1, dulezitost: 5, zit: 4 };
  const coll = { areaVlq: { Art: { weeks: {
    "2026-12-14": good,
    "2026-12-21": { ...good, zit: 6 },
    "2026-12-28": { ...good, dulezitost: 0 },
    "2027-01-04": { ...good, spaceNext: "invalid" },
    [week]: good,
    "2027-01-18": good,
  }}}};
  const art = overview(coll).rows[1];
  assert.equal(art.count, 2);
  assert.equal(art.mean, 4);
  assert.deepEqual([art.more, art.less, art.same], [0, 0, 0]);
  assert.equal(overview(coll, 13).rows[1].count, 3);
  assert.deepEqual(overview(coll, 5), { weeks: [], rows: [] });
  assert.deepEqual(landscapeOverview({ areas, coll, week: "2027-01-12", span: 4 }), { weeks: [], rows: [] });
});
