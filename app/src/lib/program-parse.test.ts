import { expect, test } from "bun:test";
import { parseProgramRows, normalizeRange } from "./program-parse";

const hdr = ["شماره هفته", "نام سوره", "روز هفته", "تاریخ شمسی", "برنامه حفظ جدید (حدود ۳ سطر)", "مرور ده درس (واحدهای زنجیره‌ای)", "سبد کل (مرور صفحات قبلی)"];
const DAYS = ["شنبه", "یکشنبه", "دوشنبه", "سه شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];
const week = (n: number, title: string, rows: string[][]) => [[title], ...rows.map((r, i) => [`هفته ${n}`, "x", DAYS[i], "d", ...r])];

test("workbook layout with «هفته N» in the first column", () => {
  const rows = [["تقویم"], hdr, ...week(1, "🔹 هفته 1 - سوره مبارکه الفتح (حفظ فعال)", [
    ["سوره الفتح آیات 1 تا 2", "-", "صفحات 508 و 509"], ["سوره الأحزاب آیه 3", "آیات 1 تا 2 الفتح", "-"], ["تثبیت و مرور محفوظات هفته", "مرور صفحه 511 عثمان طه", "-"],
    ["-", "-", "-"], ["-", "-", "-"], ["-", "-", "-"], ["تعطیل (استراحت)", "-", "-"]]),
  ...week(2, "🔹 هفته 2 - سوره مبارکه الفتح (هفته آزمون)", DAYS.map(() => ["بدون حفظ جدید", "-", "-"]))];
  const r = parseProgramRows(rows);
  expect(r.weeks.length).toBe(2);
  const d = r.weeks[0].days;
  expect(d[0]).toEqual({ kind: "new", new: "آیات ۱ تا ۲ سوره فتح", review: [], basket: ["صفحات ۵۰۸ و ۵۰۹"] });
  expect(d[1].new).toBe("آیه ۳ سوره احزاب");
  expect(d[1].review).toEqual(["آیات ۱ تا ۲ سوره فتح"]);
  expect(d[2]).toMatchObject({ kind: "rest", new: null });
  expect(d[2].review[0]).toBe("تثبیت و مرور محفوظات هفته");
  expect(d[6].kind).toBe("rest");
  expect(r.weeks[1].days[0].kind).toBe("class");
});
test("range spellings from the workbooks", () => {
  expect(normalizeRange("آیات 1 تا 7حجرات")).toBe("آیات ۱ تا ۷ سوره حجرات");
  expect(normalizeRange("آیه 1و2 الفتح")).toBe("آیات ۱ و ۲ سوره فتح");
  expect(normalizeRange("سوره الأنفال آیات 3 تا 5")).toBe("آیات ۳ تا ۵ سوره انفال");
  expect(normalizeRange("سوره آل عمران آیات 38 تا 39")).toBe("آیات ۳۸ تا ۳۹ سوره عمران");
  expect(normalizeRange("آیات 28 تا 37 آل عمران")).toBe("آیات ۲۸ تا ۳۷ سوره عمران");
  expect(normalizeRange("آیه 5 سوره التوبة")).toBe("آیه ۵ سوره توبه");
  expect(normalizeRange("سوره آل\u200cعمران آیه  50")).toBe("آیه ۵۰ سوره عمران");   // ZWNJ spelling in the 2026-12 online workbook
  expect(normalizeRange("آِیات 34 تا 45 سوره انفال")).toBe("آیات ۳۴ تا ۴۵ سوره انفال");
  expect(normalizeRange("آیات آیات 21 تا 24 سوره حشر")).toBe("آیات ۲۱ تا ۲۴ سوره حشر");
  expect(normalizeRange("1 تا 5 سوره احزاب")).toBe("آیات ۱ تا ۵ سوره احزاب");
  expect(normalizeRange("آیات 1 تا 9 آیات سوره آل\u200cعمران")).toBe("آیات ۱ تا ۹ سوره عمران");
  expect(normalizeRange("آیات 27 سوره فتح")).toBe("آیه ۲۷ سوره فتح");
});
