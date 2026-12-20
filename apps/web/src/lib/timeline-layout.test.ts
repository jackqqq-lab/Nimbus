import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLayout, runsBetween } from "./timeline-layout.ts";

const days = [
  { day: "2026-12-19", count: 4 },
  { day: "2026-12-01", count: 1 },
  { day: "2026-11-30", count: 2 },
  { day: "2025-01-01", count: 1 },
];

const shape = (zoom: "day" | "month" | "year" | "all") =>
  buildLayout(days, 3, zoom).rows.map((row) => (row.type === "header" ? row.day : row.count));

test("baris dikelompokkan sesuai zoom dan tidak menyisakan celah di tengah kelompok", () => {
  assert.deepEqual(shape("day"), ["2026-12-19", 3, 1, "2026-12-01", 1, "2026-11-30", 2, "2025-01-01", 1]);
  assert.deepEqual(shape("month"), ["2026-12-19", 3, 2, "2026-11-30", 2, "2025-01-01", 1]);
  assert.deepEqual(shape("year"), ["2026-12-19", 3, 3, 1, "2025-01-01", 1]);
  assert.deepEqual(shape("all"), [3, 3, 2]);
});

test("setiap foto muncul tepat sekali dan firstRow menunjuk baris awal bulannya", () => {
  for (const zoom of ["day", "month", "year", "all"] as const) {
    const { rows, months } = buildLayout(days, 3, zoom);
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

test("rentang pilihan sama dari dua arah dan melewati batas bulan", () => {
  const { months } = buildLayout(days, 3, "day");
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
