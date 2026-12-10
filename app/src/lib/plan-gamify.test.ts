import { expect, test } from "bun:test";
import { computeStats, levelOf, needOf, type PlanWeekLite } from "./plan-gamify";
const add = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const day = (nw: string | null, review: string[] = [], basket: string[] = []) => ({ new: nw, review, basket });
const weeks: PlanWeekLite[] = [{ week_number: 1, start_date: "2026-12-05", days: [day("آیه ۱ سوره فتح", [], ["صفحات ۵۰۸"]), day("آیه ۲ سوره فتح", ["آیه ۱ سوره فتح"]), day(null, ["آیه ۲ سوره فتح"]), day(null), day(null), day(null), day(null)] }];

test("needs (as hefz-app): review daily; memorize/listen/translate only with new verses", () => {
  expect(needOf(weeks, 0, 0)).toEqual({ memorize: true, review: true, listen: true, translate: true });
  expect(needOf(weeks, 0, 2)).toEqual({ memorize: false, review: true, listen: false, translate: false });
});
test("points: 20/10/5/5 plus 10 for a full day; streak and level", () => {
  const t = new Set(["1:0:memorize", "1:0:review", "1:0:listen", "1:0:translate", "1:1:memorize"]);
  const s = computeStats(weeks, t, "2026-12-06", add);
  expect(s.xp).toBe(20 + 10 + 5 + 5 + 10 + 20);
  expect(s.fullDays).toBe(1);
  expect(s.streak).toBe(1);   // today (day 1) unfinished: the streak counts up to yesterday
  expect(s.badges).toContain("day1");
  expect(levelOf(s.xp).name).toBe("زائر");
  expect(levelOf(100).name).toBe("طالب");
  expect(levelOf(5000).next).toBeNull();
});
test("future days and ticks on tasks a day does not need score nothing", () => {
  const t = new Set(["1:3:memorize", "1:6:listen"]);
  expect(computeStats(weeks, t, "2026-12-06", add).xp).toBe(0);
  expect(computeStats(weeks, new Set(["1:2:listen"]), "2026-12-07", add).xp).toBe(0);   // listen on a no-new day scores nothing
  expect(computeStats(weeks, new Set(), "2026-12-06", add).streak).toBe(0);
});

import { isClassDay } from "./plan.server";
test("class day is read per class from its free-text setting", () => {
  expect(isClassDay("یکشنبه", 1)).toBe(true);
  expect(isClassDay("یکشنبه", 0)).toBe(false);   // «شنبه» inside «یکشنبه» is not Saturday
  expect(isClassDay("شنبه و دوشنبه", 0)).toBe(true);
  expect(isClassDay("شنبه و دوشنبه", 2)).toBe(true);
  expect(isClassDay("سه شنبه", 3)).toBe(true);
  expect(isClassDay("پنج‌شنبه", 0)).toBe(false);
  expect(isClassDay("", 1)).toBe(false);
  expect(isClassDay(null, 1)).toBe(false);
});
