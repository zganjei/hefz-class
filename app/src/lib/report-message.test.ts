import { expect, test } from "bun:test";
import { buildReportMessage } from "./report-message";

test("ticks and crosses, unassigned items left out", () => {
  const t = buildReportMessage("شنبه ۱۰ آذر", [
    { label: "حفظ", ranges: ["2:1-5"], done: true },
    { label: "مرور", ranges: ["1:1-7"], done: false },
    { label: "ترجمه", ranges: [], done: false },
  ]);
  expect(t).toBe("گزارش شنبه ۱۰ آذر\n✅ حفظ\n❌ مرور");
});
