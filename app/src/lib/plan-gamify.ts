// Pure rules for the learner's plan screen. MIRRORS hefz-app index.html (need / tasksOf / XP / LEVELS / BADGES / totals): keep names and logic in sync.
// Tasks a day needs (hefz-app need()): «مرور» every day; «حفظ», «استماع», «ترجمه» only on a day with new verses.
export const TASKS = ["memorize", "review", "listen", "translate"] as const;
export type Task = (typeof TASKS)[number];
export const TASK_LABELS: Record<Task, string> = { memorize: "حفظ", review: "مرور", listen: "استماع", translate: "ترجمه" };
/** Stored under these names in the tick tables (their CHECK constraint predates «review»; «مرور» is kept as the old «مرور ده درس» item). */
export const STORED: Record<Task, string> = { memorize: "memorize", review: "review10", listen: "listen", translate: "translate" };
const FROM_STORED: Record<string, Task> = { memorize: "memorize", review10: "review", listen: "listen", translate: "translate" };
/** Stored tick row -> "week:day:task" key (rows of items the screen no longer shows, e.g. تدبر, are skipped). */
export function tickKey(week: number, day: number, stored: string): string | null { const t = FROM_STORED[stored]; return t ? `${week}:${day}:${t}` : null; }
export const POINTS: Record<Task, number> = { memorize: 20, review: 10, listen: 5, translate: 5 };
export const FULL_DAY_BONUS = 10;
export const LEVELS: [number, string][] = [[0, "زائر"], [100, "طالب"], [250, "تالی"], [450, "حافظِ نو"], [700, "مُرتِّل"], [1000, "سالک"], [1400, "ذاکر"], [1900, "قاری"], [2500, "حافظ"], [3200, "نورانی"]];

export type PlanDayLite = { new: string | null; review: string[]; basket: string[] };
export type PlanWeekLite = { week_number: number; start_date: string | null; days: PlanDayLite[] };

export function needOf(weeks: PlanWeekLite[], wi: number, di: number): Record<Task, boolean> {
  const hasNew = !!weeks[wi].days[di].new;
  return { memorize: hasNew, review: true, listen: hasNew, translate: hasNew };
}
export const neededTasks = (n: Record<Task, boolean>) => TASKS.filter(t => n[t]);

export function levelOf(xp: number) {
  let i = 0; LEVELS.forEach((l, j) => { if (xp >= l[0]) i = j; });
  const cur = LEVELS[i], nxt = LEVELS[i + 1] ?? null;
  return { index: i, name: cur[1], from: cur[0], next: nxt ? { name: nxt[1], at: nxt[0] } : null };
}

export type Stats = { xp: number; fullDays: number; streak: number; best: number; counts: Record<Task, number>; level: ReturnType<typeof levelOf>; badges: string[] };
/** ticks: set of "week:day:task" with week = week_number and task one of TASKS (already mapped back from storage). today: ISO date. */
export function computeStats(weeks: PlanWeekLite[], ticks: Set<string>, today: string, addDays: (iso: string, n: number) => string): Stats {
  let xp = 0, fullDays = 0, run = 0, best = 0;
  const counts: Record<Task, number> = { memorize: 0, review: 0, listen: 0, translate: 0 };
  const fullFlags: boolean[] = [];   // one per dated day up to today, in order
  let weeksDone = false;
  weeks.forEach((w, wi) => {
    if (!w.start_date) return;
    let weekFull = true, weekHasNew = false;
    w.days.forEach((_, di) => {
      const date = addDays(w.start_date!, di); if (date > today) return;
      const need = needOf(weeks, wi, di), list = neededTasks(need);
      let all = list.length > 0;
      for (const t of TASKS) { const on = ticks.has(`${w.week_number}:${di}:${t}`); if (on && need[t]) { xp += POINTS[t]; counts[t]++; } if (need[t] && !on) all = false; }
      if (all) { xp += FULL_DAY_BONUS; fullDays++; }
      if (need.memorize) { weekHasNew = true; if (!ticks.has(`${w.week_number}:${di}:memorize`)) weekFull = false; }
      if (all) { run++; best = Math.max(best, run); } else if (date < today) run = 0;
      fullFlags.push(all);
    });
    if (weekHasNew && weekFull && addDays(w.start_date, 6) <= today) weeksDone = true;
  });
  // streak: consecutive full days ending today (or yesterday while today is unfinished)
  let i = fullFlags.length - 1, streak = 0;
  const lastDate = weeks.flatMap(w => w.start_date ? w.days.map((_, di) => addDays(w.start_date!, di)) : []).filter(d => d <= today).pop();
  if (i >= 0 && !fullFlags[i] && lastDate === today) i--;
  while (i >= 0 && fullFlags[i]) { streak++; i--; }
  const badges: string[] = [];
  if (xp > 0) badges.push("first");
  if (fullDays >= 1) badges.push("day1");
  if (best >= 3) badges.push("s3");
  if (best >= 7) badges.push("s7");
  if (best >= 14) badges.push("s14");
  if (weeksDone) badges.push("wk");
  if (counts.listen >= 20) badges.push("l20");
  if (counts.review >= 20) badges.push("r20");
  if (xp >= 500) badges.push("x500");
  return { xp, fullDays, streak, best, counts, level: levelOf(xp), badges };
}
export const BADGES: { key: string; icon: string; name: string; hint: string }[] = [
  { key: "first", icon: "sprout", name: "نخستین گام", hint: "اولین تیک" },
  { key: "day1", icon: "sun", name: "روز کامل", hint: "همه‌ی کارهای یک روز" },
  { key: "s3", icon: "flame", name: "سه روز پیاپی", hint: "۳ روز کامل پشت‌سرهم" },
  { key: "s7", icon: "moon", name: "هفت روز پیاپی", hint: "۷ روز کامل پشت‌سرهم" },
  { key: "s14", icon: "star", name: "چهارده روز پیاپی", hint: "۱۴ روز کامل پشت‌سرهم" },
  { key: "wk", icon: "book", name: "هفته‌ی حفظ", hint: "حفظ همه‌ی روزهای یک هفته" },
  { key: "l20", icon: "head", name: "شنونده", hint: "۲۰ بار استماع" },
  { key: "r20", icon: "cycle", name: "مرورگر", hint: "۲۰ بار مرور" },
  { key: "x500", icon: "gem", name: "پانصد امتیاز", hint: "۵۰۰ امتیاز" },
];

/** Done / needed task counts of one day. */
export function dayCount(weeks: PlanWeekLite[], wi: number, di: number, ticks: Set<string>) {
  const need = needOf(weeks, wi, di), list = neededTasks(need), wn = weeks[wi].week_number;
  return { need: list.length, done: list.filter(t => ticks.has(`${wn}:${di}:${t}`)).length };
}
