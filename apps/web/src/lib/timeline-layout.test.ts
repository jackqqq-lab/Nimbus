import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLayout, runsBetween } from "./timeline-layout.ts";

const raw = [
  { day: "2026-12-19", count: 4 },
  { day: "2026-12-01", count: 1 },
  { day: "2026-11-30", count: 2 },
  { day: "2025-01-01", count: 1 },
];
// All photos are square and 300 wide with a target height of 100, so three photos per row.
const days = raw.map((day) => ({ ...day, ratios: Array<number>(day.count).fill(1) }));
const layout = (zoom: "day" | "month" | "year" | "all") => buildLayout(days, 300, 100, 0, zoom);

const shape = (zoom: "day" | "month" | "year" | "all") =>
  layout(zoom).rows.map((row) => (row.type === "header" ? row.day : row.count));

test("rows are grouped by zoom and leave no gap in the middle of a group", () => {
  assert.deepEqual(shape("day"), ["2026-12-19", 3, 1, "2026-12-01", 1, "2026-11-30", 2, "2025-01-01", 1]);
  assert.deepEqual(shape("month"), ["2026-12-19", 3, 2, "2026-11-30", 2, "2025-01-01", 1]);
  assert.deepEqual(shape("year"), ["2026-12-19", 3, 3, 1, "2025-01-01", 1]);
  assert.deepEqual(shape("all"), [3, 3, 2]);
});

test("every photo appears exactly once and firstRow points to the month's first row", () => {
  for (const zoom of ["day", "month", "year", "all"] as const) {
    const { rows, months } = layout(zoom);
    const seen = rows.flatMap((row) =>
      row.type === "tiles"
        ? row.runs.flatMap(({ month, offset, count }) => Array.from({ length: count }, (_, n) => `${month}:${offset + n}`))
        : [],
    );
    assert.deepEqual(
      seen,
      months.flatMap(({ month, count }) => Array.from({ length: count }, (_, n) => `${month}:${n}`)),
    );
    for (const { month, firstRow } of months) {
      const row = rows[firstRow]!;
      assert.ok(row.type === "header" ? row.month === month : row.runs.some((run) => run.month === month && run.offset === 0));
    }
  }
});

test("a selection range is the same from both directions and crosses month boundaries", () => {
  const { months } = layout("day");
  const a = { month: "2026-12", offset: 3 };
  const b = { month: "2025-01", offset: 0 };
  const expected = [
    { month: "2026-12", offset: 3, count: 2 },
    { month: "2026-11", offset: 0, count: 2 },
    { month: "2025-01", offset: 0, count: 1 },
  ];
  assert.deepEqual(runsBetween(months, a, b), expected);
  assert.deepEqual(runsBetween(months, b, a), expected);
  assert.deepEqual(runsBetween(months, a, a), [{ ...a, count: 1 }]);
});

test("wide and narrow photos fill the row up to the page width", () => {
  const wide = [{ day: "2026-12-19", count: 3, ratios: [2, 1, 1] }];
  const { rows } = buildLayout(wide, 400, 100, 0, "all");
  const row = rows[0]!;
  assert.ok(row.type === "tiles" && row.closed);
  assert.equal(row.type === "tiles" && row.height, 100);
});
