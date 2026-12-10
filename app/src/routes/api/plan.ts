import { normClassName } from "../../lib/class-name";
import { createFileRoute } from "@tanstack/react-router";
import { bindings } from "../../lib/bindings.server";
import { currentUser, jsonError } from "../../lib/auth.server";
import { canManageClass } from "../../lib/access.server";
import { defaultClassWeek, expandWeek, stockholmToday, addDays, dayIndexOf, isClassDay, jalaliLabel, isIsoDate, locateDay, DAY_NAMES, DAILY_ITEMS, type DailyItem, type PlanDay } from "../../lib/plan.server";
import { programForClass, programForUser, type ClassProgram } from "../../lib/program.server";
import { resolveRange, quranComUrl, audioFor, translationFor } from "../../lib/quran.server";
import { TASKS, STORED, TASK_LABELS, tickKey, needOf, neededTasks, computeStats, dayCount, type Task } from "../../lib/plan-gamify";
import { hasRoleSql } from "../../lib/roles";
import { videosForWeeks, seenCounts } from "../../lib/video.server";

const TRACK = "online";   // an offline track will reuse hefz_daily_ticks.track later

type WeekRow = { week_number: number; title: string; mushaf_page: number | null; mushaf_page2: number | null; start_date: string | null; days: PlanDay[] };
const WEEK_SQL = "SELECT week_number,title,mushaf_page,mushaf_page2,start_date::text AS start_date,days FROM hefz_plan_weeks";
const isOpen = (w: { start_date: string | null }, today: string) => !w.start_date || w.start_date <= today;
const newDays = (w: { days: PlanDay[] }) => w.days.map((d, i) => (d.kind === "new" ? i : -1)).filter(i => i >= 0);
const newDaysOf = (w: { days: PlanDay[] }) => w.days.map((d, i) => (d.new ? i : -1)).filter(i => i >= 0);
type Prog = ClassProgram | null;
/** All of a learner's ticks as "week:day:task" keys (program ticks, or the global track plus the weekly «حفظ» ticks). */
async function userTicks(DB: any, userId: string, prog: Prog): Promise<Set<string>> {
 const out = new Set<string>(), add = (rows: any[], wk: string) => { for (const r of rows || []) { const k = tickKey(r[wk], r.day_index, r.item); if (k) out.add(k); } };
 if (prog) add((await DB.prepare("SELECT week_index,day_index,item FROM hefz_program_ticks WHERE user_id=? AND program_id=?").bind(userId, prog.programId).all()).results, "week_index");
 else {
  add((await DB.prepare("SELECT week_number,day_index,item FROM hefz_daily_ticks WHERE user_id=? AND track=?").bind(userId, TRACK).all()).results, "week_number");
  add(((await DB.prepare("SELECT week_number,day_index FROM hefz_plan_progress WHERE user_id=?").bind(userId).all()).results || []).map((r: any) => ({ ...r, item: "memorize" })), "week_number");
 }
 return out;
}
const storedOf = (item: string): string | null => (TASKS as readonly string[]).includes(item) ? STORED[item as Task] : (DAILY_ITEMS as readonly string[]).includes(item) ? item : null;

export const Route = createFileRoute("/api/plan")({ server: { handlers: {
 GET: async ({ request }) => {
  const user = await currentUser(request); if (!user) return jsonError("ابتدا وارد شوید.", 401);
  const { DB } = bindings(); if (!DB) return jsonError("پایگاه داده آماده نیست.", 503);
  const url = new URL(request.url); const today = stockholmToday();
  const classId = url.searchParams.get("classId");

  const rangesParam = url.searchParams.get("verses");   // verse text for tapped ranges, "|"-separated
  if (rangesParam) return Response.json({ blocks: rangesParam.split("|").slice(0, 12).map(r => resolveRange(r)).filter(Boolean) });
  // A class (or a learner's first class with a program) can follow its own program; otherwise the global plan applies.
  const prog: ClassProgram | null = classId ? await programForClass(DB, classId) : await programForUser(DB, user.id);
  const all: WeekRow[] = prog ? prog.weeks : (await DB.prepare(`${WEEK_SQL} ORDER BY week_number`).all<WeekRow>()).results || [];
  const progInfo = prog ? { id: prog.programId, name: prog.name } : null;
  const dated = all.filter(w => w.start_date && w.start_date <= today);
  const lastDated = dated.length ? dated[dated.length - 1] : null;
  // Program ended (today is past its last week): no "current" week any more.
  const currentWeek = lastDated && !(prog && today > addDays(lastDated.start_date!, 6)) ? lastDated.week_number : null;

  if (url.searchParams.get("today")) {   // learner's checklist for today (online track)
   const dateParam = url.searchParams.get("date");
   if (dateParam !== null && !isIsoDate(dateParam)) return jsonError("تاریخ نامعتبر است.");
   const target = dateParam ?? today;
   const openDated = all.filter(w => w.start_date && isOpen(w, today));   // weeks not yet opened stay hidden
   const hit = locateDay(openDated, target);
   if (!hit) { if (dateParam !== null) return jsonError("برای این روز برنامه‌ای وجود ندارد.", 404); return Response.json({ track: TRACK, program: progInfo, today, week: null, day: null, items: [] }); }
   const week = hit.week, idx = hit.idx;
   const date = addDays(week.start_date!, idx);
   const prev = addDays(date, -1), next = addDays(date, 1);
   const day = week.days[idx];
   const ticks = await userTicks(DB, user.id, prog);
   const clsRow = await DB.prepare(prog ? "SELECT class_day FROM classes WHERE id=?" : "SELECT c.class_day FROM class_members m JOIN classes c ON c.id=m.class_id WHERE m.user_id=? ORDER BY m.joined_at,c.id LIMIT 1").bind(prog ? prog.classId : user.id).first<{ class_day: string | null }>();
   const classDayName = clsRow?.class_day ?? "";
   const wi = all.findIndex(w => w.week_number === week.week_number), need = needOf(all, wi, idx);
   const wVideos = prog ? (await videosForWeeks(DB, prog.programId, [week.week_number], user.id)).get(week.week_number) ?? [] : [];   // the week is open (openDated), so its videos are visible
   const stats = computeStats(all, ticks, today, addDays);
   const strip = week.days.map((_, i) => ({ index: i, name: DAY_NAMES[i], date: addDays(week.start_date!, i), classDay: isClassDay(classDayName, i), ...dayCount(all, wi, i, ticks) }));
   const newDays = newDaysOf(week), newAll = all.flatMap(w => w.start_date && w.start_date <= today ? newDaysOf(w).map(i => `${w.week_number}:${i}:memorize`) : []);
   const items = neededTasks(need).map(key => {
    const ranges = key === "review" ? [...day.review, ...day.basket] : day.new ? [day.new] : [];
    return { key, label: TASK_LABELS[key], ranges, review: key === "review" ? day.review : undefined, basket: key === "review" ? day.basket : undefined, done: ticks.has(`${week.week_number}:${idx}:${key}`),
     ...(key === "memorize" ? { links: ranges.map(quranComUrl) } : {}), ...(key === "listen" ? { audio: ranges.map(audioFor) } : {}), ...(key === "translate" ? { translation: ranges.map(translationFor) } : {}) };
   });
   return Response.json({ track: TRACK, program: progInfo, videos: wVideos, today, week: { week_number: week.week_number, title: week.title }, day: { index: idx, name: DAY_NAMES[idx], date, jdate: jalaliLabel(date), kind: day.kind, isClassDay: isClassDay(classDayName, idx), isToday: date === today, future: date > today, prev: locateDay(openDated, prev) ? prev : null, next: locateDay(openDated, next) ? next : null },
    items, strip, stats: { ...stats, memorizedDays: newAll.filter(k => ticks.has(k)).length, memorizeDays: newAll.length, weekMemorized: newDays.filter(i => ticks.has(`${week.week_number}:${i}:memorize`)).length, weekMemorize: newDays.length } });
  }

  if (classId && url.searchParams.get("roster")) {   // class roster for the class's own teachers and admins (contains national IDs: never log)
   if (!(await canManageClass(DB, user, classId))) return jsonError("دسترسی ندارید.", 403);
   const cls = await DB.prepare("SELECT id,name FROM classes WHERE id=?").bind(classId).first<{ id: string; name: string }>();
   if (!cls) return jsonError("کلاس پیدا نشد.", 404);
   const norm = normClassName;
   const tail = (s: unknown) => String(s ?? "").replace(/[۰-۹]/g, d => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[^0-9]/g, "").slice(-10);
   const cn = norm(cls.name);
   const reg = ((await DB.prepare("SELECT id,full_name,code,class_name,class_day,class_time,level,education,hifz_amount,tadabbur_amount,phone,notes FROM registry_people WHERE kind='student' AND status='active' ORDER BY full_name").all<any>()).results || [])
    .filter(r => { const rn = norm(r.class_name); return rn.length >= 3 && cn.length >= 3 && (rn === cn || rn.includes(cn) || cn.includes(rn)); });
   const users = (await DB.prepare("SELECT u.id,u.display_name,u.email,u.phone,(SELECT a.national_id FROM applications a WHERE lower(a.email)=lower(u.email) AND a.national_id IS NOT NULL AND a.national_id<>'' ORDER BY a.created_at DESC LIMIT 1) AS national_id FROM class_members m JOIN users u ON u.id=m.user_id WHERE m.class_id=? AND " + hasRoleSql("u", "memorizer") + " AND u.active=1 ORDER BY u.display_name").bind(classId).all<any>()).results || [];
   const progress = (prog
    ? (await DB.prepare("SELECT t.user_id,COUNT(*) AS n,MAX(t.done_at) AS last FROM hefz_program_ticks t JOIN class_members m ON m.user_id=t.user_id AND m.class_id=? WHERE t.program_id=? AND t.item='memorize' GROUP BY t.user_id").bind(classId, prog.programId).all<any>()).results
    : (await DB.prepare("SELECT p.user_id,COUNT(*) AS n,MAX(p.done_at) AS last FROM hefz_plan_progress p JOIN class_members m ON m.user_id=p.user_id AND m.class_id=? GROUP BY p.user_id").bind(classId).all<any>()).results) || [];
   const scores = (await DB.prepare("SELECT qa.user_id,cw.week_number,cw.title AS week_title,cl.title AS lesson_title,qa.score,qa.max_score,qa.passed FROM quiz_attempts qa JOIN course_lessons cl ON cl.id=qa.lesson_id JOIN course_weeks cw ON cw.id=cl.week_id JOIN class_members m ON m.user_id=qa.user_id AND m.class_id=? WHERE qa.question_type='final' ORDER BY qa.submitted_at DESC").bind(classId).all<any>()).results || [];
   const used = new Set<string>();
   const rows = users.map(u => {
    const r = reg.find(x => !used.has(x.id) && ((tail(x.phone) && tail(x.phone) === tail(u.phone)) || norm(x.full_name) === norm(u.display_name)));
    if (r) used.add(r.id);
    const p = progress.find(x => x.user_id === u.id);
    const seen = new Set<string>(), mine = scores.filter(s => s.user_id === u.id).filter(s => { const k = s.week_number + "|" + s.lesson_title; if (seen.has(k)) return false; seen.add(k); return true; });
    return { name: u.display_name, registered: true, phone: u.phone || r?.phone || null, email: u.email as string | null, nationalId: (u.national_id as string | null) || null, code: r?.code || null, level: r?.level || null, education: r?.education || null, hifzAmount: r?.hifz_amount || null, tadabburAmount: r?.tadabbur_amount || null, notes: r?.notes || null,
     hefz: { daysDone: Number(p?.n || 0) }, scores: mine.map(s => ({ week: s.week_number, weekTitle: s.week_title, lesson: s.lesson_title, score: Number(s.score), max: Number(s.max_score), passed: !!s.passed })) };
   });
   for (const r of reg) if (!used.has(r.id)) rows.push({ name: r.full_name, registered: false, phone: r.phone || null, email: null, nationalId: null, code: r.code || null, level: r.level || null, education: r.education || null, hifzAmount: r.hifz_amount || null, tadabburAmount: r.tadabbur_amount || null, notes: r.notes || null, hefz: { daysDone: 0 }, scores: [] });
   // Position of the class = its own program only; the global date-based plan is NOT the class's position.
   const wk = prog && currentWeek ? all.find(w => w.week_number === currentWeek) : null;
   const positionNote = (await DB.prepare("SELECT position_note FROM classes WHERE id=?").bind(classId).first<any>())?.position_note || "";
   const sched = reg[0] ? [reg[0].class_day, reg[0].class_time].filter(Boolean).join(" · ") : "";
   return Response.json({ className: cls.name, schedule: sched, program: progInfo, programEnded: !!prog && !wk, positionNote, currentWeek: wk ? { week_number: wk.week_number, title: wk.title } : null, sessionsHeld: null, rows });
  }

  if (classId) {   // teacher / admin report for one class
   if (!(await canManageClass(DB, user, classId))) return jsonError("دسترسی ندارید.", 403);
   const wanted = defaultClassWeek({ requested: Number(url.searchParams.get("week")) || null, hasProgram: !!prog, currentWeek, lastDatedWeek: lastDated?.week_number ?? null, weeks: all, today });
   const week = all.find(w => w.week_number === wanted && isOpen(w, today));
   if (!week) return jsonError(prog && !dated.length ? `برنامهٔ این کلاس (${prog.name}) از ${jalaliLabel(prog.startDate)} شروع می‌شود.` : "هفته پیدا نشد یا هنوز باز نشده است.", 404);
   const members = (await DB.prepare("SELECT u.id,u.display_name FROM class_members m JOIN users u ON u.id=m.user_id WHERE m.class_id=? AND (" + hasRoleSql("u", "memorizer") + " OR " + hasRoleSql("u", "admin") + ") AND u.active=1 ORDER BY u.display_name").bind(classId).all<{ id: string; display_name: string }>()).results || [];
   type Tick = { user_id: string; day_index: number; done_at: string };
   const prog2: Tick[] = (prog
    ? (await DB.prepare("SELECT t.user_id,t.day_index,t.done_at FROM hefz_program_ticks t JOIN class_members m ON m.user_id=t.user_id AND m.class_id=? WHERE t.program_id=? AND t.week_index=? AND t.item='memorize'").bind(classId, prog.programId, week.week_number).all<Tick>()).results
    : (await DB.prepare("SELECT p.user_id,p.week_number,p.day_index,p.done_at FROM hefz_plan_progress p JOIN class_members m ON m.user_id=p.user_id AND m.class_id=? WHERE p.week_number=?").bind(classId, week.week_number).all<Tick>()).results) || [];
   const totals = (prog
    ? (await DB.prepare("SELECT t.user_id,COUNT(*) AS n FROM hefz_program_ticks t JOIN class_members m ON m.user_id=t.user_id AND m.class_id=? WHERE t.program_id=? AND t.item='memorize' GROUP BY t.user_id").bind(classId, prog.programId).all<{ user_id: string; n: number }>()).results
    : (await DB.prepare("SELECT p.user_id,COUNT(*) AS n FROM hefz_plan_progress p JOIN class_members m ON m.user_id=p.user_id AND m.class_id=? GROUP BY p.user_id").bind(classId).all<{ user_id: string; n: number }>()).results) || [];
   const days = expandWeek(week, today, new Set());
   const wi2 = all.findIndex(w => w.week_number === week.week_number), memberTicks = new Map<string, Set<string>>();
   {  // every member's ticks as week:day:task keys, for level / points / per-day task counts
    const rows = (prog
     ? (await DB.prepare("SELECT t.user_id,t.week_index AS wk,t.day_index,t.item FROM hefz_program_ticks t JOIN class_members m ON m.user_id=t.user_id AND m.class_id=? WHERE t.program_id=?").bind(classId, prog.programId).all<any>()).results
     : (await DB.prepare("SELECT t.user_id,t.week_number AS wk,t.day_index,t.item FROM hefz_daily_ticks t JOIN class_members m ON m.user_id=t.user_id AND m.class_id=? WHERE t.track=?").bind(classId, TRACK).all<any>()).results) || [];
    for (const r of rows) { const k = tickKey(r.wk, r.day_index, r.item); if (k) { if (!memberTicks.has(r.user_id)) memberTicks.set(r.user_id, new Set()); memberTicks.get(r.user_id)!.add(k); } }
   }
   const wv = prog ? (await videosForWeeks(DB, prog.programId, [week.week_number], null)).get(week.week_number) ?? [] : [];
   const seen = await seenCounts(DB, classId, wv.map(v => v.id));
   return Response.json({
    videos: wv.map(v => ({ ...v, seen: seen.get(v.id) ?? 0, total: members.length })),
    program: progInfo, positionNote: (await DB.prepare("SELECT position_note FROM classes WHERE id=?").bind(classId).first<any>())?.position_note || "", currentWeek: prog ? currentWeek : null, currentWeekTitle: prog ? all.find(w => w.week_number === currentWeek)?.title ?? null : null, week: { week_number: week.week_number, title: week.title, mushaf_page: week.mushaf_page, mushaf_page2: week.mushaf_page2, start_date: week.start_date, newDays: newDays(week), days: days.map(d => ({ index: d.index, name: d.name, jdate: d.jdate, kind: d.kind, new: d.new, future: d.future })) },
    weeks: all.filter(w => isOpen(w, today)).map(w => ({ week_number: w.week_number, title: w.title })),
    members: members.map(m => { const mt = memberTicks.get(m.id) ?? new Set<string>(), st = computeStats(all, mt, today, addDays);
     return { id: m.id, name: m.display_name, done: prog2.filter(p => p.user_id === m.id).map(p => p.day_index), lastTick: prog2.filter(p => p.user_id === m.id).map(p => p.done_at).sort().pop() || null, totalDone: Number(totals.find(t => t.user_id === m.id)?.n || 0),
      level: st.level.name, levelNo: st.level.index + 1, xp: st.xp, streak: st.streak, fullDays: st.fullDays,
      weekTasks: week.days.map((_, i) => dayCount(all, wi2, i, mt)) }; }),
   });
  }

  const mine = (prog
   ? (await DB.prepare("SELECT week_index AS week_number,day_index FROM hefz_program_ticks WHERE user_id=? AND program_id=? AND item='memorize'").bind(user.id, prog.programId).all<{ week_number: number; day_index: number }>()).results
   : (await DB.prepare("SELECT week_number,day_index FROM hefz_plan_progress WHERE user_id=?").bind(user.id).all<{ week_number: number; day_index: number }>()).results) || [];
  const vmap = prog ? await videosForWeeks(DB, prog.programId, all.filter(w => isOpen(w, today)).map(w => w.week_number), user.id) : new Map();   // open weeks only: locked weeks stay hidden
  const weeks = all.map(w => {
   const open = isOpen(w, today), done = new Set(mine.filter(p => p.week_number === w.week_number).map(p => p.day_index));
   const total = newDays(w).length, doneNew = newDays(w).filter(i => done.has(i)).length;
   return { week_number: w.week_number, title: w.title, mushaf_page: w.mushaf_page, mushaf_page2: w.mushaf_page2, start_date: w.start_date, open, current: w.week_number === currentWeek, total, doneNew, videos: open ? vmap.get(w.week_number) ?? [] : [], days: open ? expandWeek(w, today, done) : [] };
  });
  return Response.json({ today, currentWeek, program: progInfo, startsOn: prog && !dated.length ? jalaliLabel(prog.startDate) : null, weeks });
 },
 POST: async ({ request }) => {
  const user = await currentUser(request); if (!user) return jsonError("ابتدا وارد شوید.", 401);
  const { DB } = bindings(); if (!DB) return jsonError("پایگاه داده آماده نیست.", 503);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  // Ticks go to the learner's class program when there is one. The client names the program it displayed; a mismatch means a stale page.
  const prog = await programForUser(DB, user.id);
  if ((body?.programId == null ? "" : String(body.programId)) !== (prog?.programId ?? "")) return jsonError("برنامهٔ کلاس شما تغییر کرده است؛ صفحه را تازه کنید.", 409);
  if (body && body.item !== undefined) {   // per-item tick on a day
   const item = storedOf(String(body.item)) as DailyItem, wn = Number(body.weekNumber), di = Number(body.dayIndex), on = body.done !== false;
   if (!item || !Number.isInteger(wn) || !Number.isInteger(di) || di < 0 || di > 6) return jsonError("درخواست نامعتبر است.");
   if (prog) {
    const pw = prog.weeks.find(w => w.week_number === wn), now = stockholmToday();
    if (!pw || !isOpen(pw, now)) return jsonError("این هفته هنوز باز نشده است.", 403);
    if (addDays(pw.start_date!, di) > now) return jsonError("روز آینده را نمی‌توان تیک زد.", 403);
    if (on) await DB.prepare("INSERT INTO hefz_program_ticks(user_id,program_id,week_index,day_index,item) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING").bind(user.id, prog.programId, wn, di, item).run();
    else await DB.prepare("DELETE FROM hefz_program_ticks WHERE user_id=? AND program_id=? AND week_index=? AND day_index=? AND item=?").bind(user.id, prog.programId, wn, di, item).run();
    return Response.json({ ok: true, weekNumber: wn, dayIndex: di, item, done: on });
   }
   const wk = await DB.prepare(`${WEEK_SQL} WHERE week_number=?`).bind(wn).first<WeekRow>();
   const now = stockholmToday();
   if (!wk || !isOpen(wk, now)) return jsonError("این هفته هنوز باز نشده است.", 403);
   if (wk.start_date && addDays(wk.start_date, di) > now) return jsonError("روز آینده را نمی‌توان تیک زد.", 403);
   if (on) await DB.prepare("INSERT INTO hefz_daily_ticks(user_id,track,week_number,day_index,item) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING").bind(user.id, TRACK, wn, di, item).run();
   else await DB.prepare("DELETE FROM hefz_daily_ticks WHERE user_id=? AND track=? AND week_number=? AND day_index=? AND item=?").bind(user.id, TRACK, wn, di, item).run();
   if (item === "memorize" && wk.days[di]?.kind === "new") {   // keep the weekly tick consistent: حفظ done == day done
    if (on) await DB.prepare("INSERT INTO hefz_plan_progress(user_id,week_number,day_index) VALUES(?,?,?) ON CONFLICT DO NOTHING").bind(user.id, wn, di).run();
    else await DB.prepare("DELETE FROM hefz_plan_progress WHERE user_id=? AND week_number=? AND day_index=?").bind(user.id, wn, di).run();
   }
   return Response.json({ ok: true, weekNumber: wn, dayIndex: di, item, done: on });
  }
  const weekNumber = Number(body?.weekNumber), dayIndex = Number(body?.dayIndex), done = body?.done !== false;
  if (!Number.isInteger(weekNumber) || !Number.isInteger(dayIndex) || dayIndex < 0 || dayIndex > 6) return jsonError("درخواست نامعتبر است.");
  if (prog) {   // weekly list tick == the day's "memorize" item
   const pw = prog.weeks.find(w => w.week_number === weekNumber), now = stockholmToday();
   if (!pw || !isOpen(pw, now)) return jsonError("این هفته هنوز باز نشده است.", 403);
   if (addDays(pw.start_date!, dayIndex) > now) return jsonError("روز آینده را نمی‌توان تیک زد.", 403);
   if (done) await DB.prepare("INSERT INTO hefz_program_ticks(user_id,program_id,week_index,day_index,item) VALUES(?,?,?,?,'memorize') ON CONFLICT DO NOTHING").bind(user.id, prog.programId, weekNumber, dayIndex).run();
   else await DB.prepare("DELETE FROM hefz_program_ticks WHERE user_id=? AND program_id=? AND week_index=? AND day_index=? AND item='memorize'").bind(user.id, prog.programId, weekNumber, dayIndex).run();
   return Response.json({ ok: true, weekNumber, dayIndex, done });
  }
  const week = await DB.prepare(`${WEEK_SQL} WHERE week_number=?`).bind(weekNumber).first<WeekRow>();
  const today = stockholmToday();
  if (!week || !isOpen(week, today)) return jsonError("این هفته هنوز باز نشده است.", 403);
  if (week.start_date) { const d = new Date(week.start_date + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + dayIndex); if (d.toISOString().slice(0, 10) > today) return jsonError("روز آینده را نمی‌توان تیک زد.", 403); }
  if (done) await DB.prepare("INSERT INTO hefz_plan_progress(user_id,week_number,day_index) VALUES(?,?,?) ON CONFLICT DO NOTHING").bind(user.id, weekNumber, dayIndex).run();
  else {   // un-ticking the weekly day also clears the day's «حفظ» item, otherwise the daily checklist would still show it done
   await DB.prepare("DELETE FROM hefz_plan_progress WHERE user_id=? AND week_number=? AND day_index=?").bind(user.id, weekNumber, dayIndex).run();
   await DB.prepare("DELETE FROM hefz_daily_ticks WHERE user_id=? AND track=? AND week_number=? AND day_index=? AND item='memorize'").bind(user.id, TRACK, weekNumber, dayIndex).run();
  }
  return Response.json({ ok: true, weekNumber, dayIndex, done });
 }
}}});
