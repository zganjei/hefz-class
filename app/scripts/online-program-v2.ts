// One-off generator for migration 0029: Zeinab's 2026-12-12 online workbook («برنامه روزانه و تفصیلی … دوره آنلاین (۳ سطر در روز)», single sheet).
// Run: bun scripts/online-program-v2.ts <file.xlsx> > /tmp/online-v2-seed.sql   (the workbook is untrusted input and never committed; only the generated plan text is)
// Layout: «هفته N - سوره … - گام 1» header, a column-header row, 7 day rows (D حفظ جدید, E مرور ده درس, F سبد کل), read by the app's own importer.
// The workbook's header numbers/surahs/«گام 1» labels are NOT trusted (the second «هفته 26» is really the 30th block, the 20 trailing «هفته 45» blocks hold the rest of توبه):
// every block is kept in file order and the title is derived from the verses of the block.
import * as XLSX from "xlsx";
import { parseProgramRows, normalizeRange, type ProgramWeek } from "../src/lib/program-parse";
import { parseRange } from "../src/lib/quran.server";

// گام of each surah, as the site's landing page lists the course steps.
const GAM: Record<string, number> = { "فتح": 1, "محمد": 1, "حجرات": 1, "جمعه": 2, "صف": 2, "حشر": 2, "منافقون": 3, "ممتحنه": 3, "انفال": 3, "احزاب": 4, "عمران": 4, "توبه": 5 };
const SURAH_NO: Record<string, string> = { "انفال": "8", "احزاب": "33", "محمد": "47", "فتح": "48", "حجرات": "49", "حشر": "59", "ممتحنه": "60", "صف": "61", "جمعه": "62", "منافقون": "63", "عمران": "3", "توبه": "9" };
const LEN: Record<string, number> = { "فتح": 29, "محمد": 38, "حجرات": 18, "صف": 14, "جمعه": 11, "حشر": 24, "منافقون": 11, "ممتحنه": 13, "انفال": 75, "احزاب": 73, "عمران": 200, "توبه": 129 };
const fa = (n: number) => String(n).replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[+d]);
const en = (s: string) => s.replace(/[۰-۹]/g, d => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
const TAG = "$" + "j" + "$";
const surahOf = (r: string) => en(r).match(/سوره\s+(\S+)$/)?.[1] ?? null;
const TITLE_NAME: Record<string, string> = { "عمران": "آل‌عمران" };

const file = process.argv[2];
const rows = XLSX.utils.sheet_to_json<unknown[]>(XLSX.read(await Bun.file(file).arrayBuffer(), { type: "array" }).Sheets[XLSX.read(await Bun.file(file).arrayBuffer(), { type: "array" }).SheetNames[0]], { header: 1 });
const parsed = parseProgramRows(rows);
console.error("blocks", parsed.weeks.length, parsed.warnings);

const inferred: string[] = [];
const problems: string[] = [];
const unresolved: string[] = [];   // review/basket items the site cannot resolve (typos in the workbook): kept as written, shown as plain text, listed for Zeinab
let lastSurahs: string[] = [];   // surahs already begun, most recent last
const weeks: ProgramWeek[] = parsed.weeks.map((w, wi) => {
  const ws = w.days.map(d => (d.new ? surahOf(d.new) : null)).find(Boolean) ?? lastSurahs[lastSurahs.length - 1];
  // A review/basket item without a surah («آیات ۲۰ تا ۲۹», «آیه ۱۴»): the latest surah learned so far that is long enough to contain it.
  const fix = (x: string, di: number): string[] => {
    const parts = x.split(/\s+و\s+(?=سوره)/).map(p => normalizeRange(p));
    return parts.map(p => {
      const m = en(p).match(/^(آیه|آیات)\s+(\d+)(?:\s+(?:تا|و)\s+(\d+))?$/);
      if (!m) return p;
      const hi = Number(m[3] ?? m[2]);
      const cand = [...lastSurahs].reverse().find(s => LEN[s] >= hi && s !== ws) ?? [...lastSurahs].reverse().find(s => LEN[s] >= hi) ?? ws;
      const out = `${p} سوره ${cand}`;
      inferred.push(`block ${wi + 1} day ${di + 1}: «${p}» -> «${out}»`);
      return out;
    });
  };
  const days = w.days.map((d, di) => ({ ...d, review: d.review.flatMap(x => fix(x, di)), basket: d.basket.flatMap(x => fix(x, di)) }));
  days.forEach((d, di) => [d.new, ...d.review, ...d.basket].forEach(r => { if (r && !parseRange(r) && !/^صفحه|^صفحات/.test(r)) (r === d.new ? problems : unresolved).push(`block ${wi + 1} day ${di + 1}: «${r}»`); }));
  days.forEach(d => { if (d.new) { const s = surahOf(d.new)!; if (!lastSurahs.includes(s)) lastSurahs.push(s); } });
  const title = `سوره ${TITLE_NAME[ws!] ?? ws} · گام ${fa(GAM[ws!])}`;
  return { title, days };
});
console.error("weeks", weeks.length, "unresolved review/basket items (kept as written)", unresolved, "\ninferred surah on", inferred.length, "items:\n" + inferred.join("\n"));

// Sanity: the new verses of all blocks are contiguous and complete per surah.
const last: Record<string, number> = {};
weeks.forEach((w, i) => w.days.forEach((d, j) => { if (!d.new) return; const r = parseRange(d.new)!; const k = Object.keys(SURAH_NO).find(s => SURAH_NO[s] === r.surah)!;
  if (r.from !== (last[k] ?? 0) + 1) problems.push(`block ${i + 1} day ${j + 1}: ${k} expected ${(last[k] ?? 0) + 1} got ${r.from}`); last[k] = r.to; }));
Object.keys(LEN).forEach(k => { if (last[k] !== LEN[k]) problems.push(`surah ${k} ends at ${last[k]} not ${LEN[k]}`); });
if (problems.length) { console.error("PROBLEMS", problems); process.exit(1); }

const json = JSON.stringify(weeks);
if (json.includes(TAG) || json.includes("'")) throw new Error("unsafe json");
console.log(`INSERT INTO hefz_programs(id,name) VALUES ('online-v2-1405','برنامه حفظ آنلاین (${fa(weeks.length)} هفته، پنج گام)') ON CONFLICT (id) DO NOTHING;
INSERT INTO hefz_program_weeks(program_id,week_index,title,days)
 SELECT 'online-v2-1405', t.ord::int, t.w->>'title', t.w->'days' FROM jsonb_array_elements(${TAG}${json}${TAG}::jsonb) WITH ORDINALITY AS t(w, ord)
 ON CONFLICT DO NOTHING;`);
