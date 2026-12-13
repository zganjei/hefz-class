// Guards migration 0029 (online program from the 2026-12-12 workbook): 93 weeks x 7 days, every new verse resolves, verses are contiguous and each surah is complete.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { parseRange } from "./quran.server";

const sql = readFileSync(new URL("../../migrations/0029_online_program_2026_12.sql", import.meta.url), "utf8");
const json = sql.match(/\$j\$(\[.*\])\$j\$::jsonb/s)![1];
type Day = { kind: string; new: string | null; review: string[]; basket: string[] };
const weeks = JSON.parse(json) as { title: string; days: Day[] }[];
const LEN: Record<string, number> = { "48": 29, "47": 38, "49": 18, "61": 14, "62": 11, "59": 24, "63": 11, "60": 13, "8": 75, "33": 73, "3": 200, "9": 129 };

test("93 weeks of 7 days, titles carry a گام", () => {
  expect(weeks.length).toBe(93);
  for (const w of weeks) { expect(w.days.length).toBe(7); expect(w.title).toMatch(/ · گام [۱-۵]$/); }
});
test("new verses are contiguous per surah and cover every surah fully", () => {
  const last: Record<string, number> = {};
  for (const w of weeks) for (const d of w.days) {
    if (!d.new) continue;
    const r = parseRange(d.new)!; expect(r).not.toBeNull();
    expect(r.from).toBe((last[r.surah] ?? 0) + 1); last[r.surah] = r.to;
  }
  expect(last).toEqual(LEN);
});
test("review and basket items are strings; every item resolves to resolve", () => {
  let bad = 0;
  for (const w of weeks) for (const d of w.days) for (const x of [...d.review, ...d.basket]) { expect(typeof x).toBe("string"); if (!parseRange(x) && !/^صفحه|^صفحات/.test(x)) bad++; }
  expect(bad).toBe(0);   // corrected workbook (2026-12-13) + wk90 «فتح 87-93» -> «سوره توبه»
});
