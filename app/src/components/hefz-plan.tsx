import { useEffect, useState } from "react";
import { displayClassName, displayClassNames } from "../lib/teacher-name";
import { Notice } from "./notice";
import { VideoList } from "./videos";
import type { VideoView } from "../lib/video";
import { LearnerPlan } from "./learner-plan";

type User = { id: string; role: "admin" | "teacher" | "memorizer"; roles?: string[]; display_name: string };
type Day = { index: number; name: string; jdate: string; kind: "new" | "class" | "rest"; new: string | null; review: string[]; basket: string[]; done: boolean; future: boolean };
type Week = { videos?: VideoView[]; week_number: number; title: string; mushaf_page: number | null; mushaf_page2: number | null; open: boolean; current: boolean; total: number; doneNew: number; days: Day[] };
const fa = (n: number | string) => String(n).replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[+d]);
async function call(path: string, body?: unknown, method = "GET") {
  const r = await fetch(path, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({ error: "پاسخ نامعتبر" }));
  if (!r.ok) throw new Error(d.error || "خطا");
  return d;
}
const pageLabel = (w: { mushaf_page: number | null; mushaf_page2: number | null }) => w.mushaf_page ? `صفحهٔ ${fa(w.mushaf_page)}${w.mushaf_page2 ? " و " + fa(w.mushaf_page2) : ""} قرآن` : "";

/** THE position of a class: its program week (derived from the program start; the «تغییر هفته» control shifts that start). The free-text note is only a fallback label when no program is attached. */
export function ClassPosition({ hasProgram, status, week, note, onAttach }: { hasProgram: boolean; status?: string; week: { week_number: number; title: string } | null; note?: string; onAttach?: () => void }) {
  if (hasProgram) return <p className="adm-position"><i>جایگاه کلاس:</i> <b>{week ? `هفتهٔ ${fa(week.week_number)} · ${week.title}` : status === "ended" ? "برنامه به پایان رسیده است" : "هنوز شروع نشده است"}</b></p>;
  return <div className="adm-position"><p><i>جایگاه (دستی):</i> <b>{note || "ثبت نشده"}</b></p><p className="plan-hint">برای نمایش هفته، یک برنامه به کلاس وصل کنید.</p>{onAttach && <button type="button" className="secondary-action" onClick={onAttach}>وصل کردن برنامه</button>}</div>;
}

type Report = { videos?: VideoView[]; program?: { id: string; name: string } | null; positionNote?: string; currentWeekTitle?: string | null; currentWeek: number | null; week: { week_number: number; title: string; mushaf_page: number | null; mushaf_page2: number | null; newDays: number[]; days: { index: number; name: string; jdate: string; kind: string; new: string | null; future: boolean }[] }; weeks: { week_number: number; title: string }[]; members: { id: string; name: string; done: number[]; lastTick: string | null; totalDone: number; level: string; levelNo: number; xp: number; streak: number; fullDays: number; weekTasks: { need: number; done: number }[] }[] };
type RosterRow = { name: string; registered: boolean; phone: string | null; email: string | null; nationalId: string | null; code: string | null; level: string | null; education: string | null; hifzAmount: string | null; tadabburAmount: string | null; notes: string | null; hefz: { daysDone: number }; scores: { week: number; weekTitle: string; lesson: string; score: number; max: number; passed: boolean }[] };
type Roster = { program?: { id: string; name: string } | null; className: string; schedule: string; currentWeek: { week_number: number; title: string } | null; programEnded?: boolean; positionNote?: string; sessionsHeld: number | null; rows: RosterRow[] };
function ClassRoster({ classId }: { classId: string }) {
  const [r, setR] = useState<Roster | null>(null), [msg, setMsg] = useState("");
  useEffect(() => { if (!classId) return; setR(null); call(`/api/plan?classId=${encodeURIComponent(classId)}&roster=1`).then(d => { setR(d); setMsg(""); }).catch(e => setMsg(e.message)); }, [classId]);
  if (msg) return <p className="error-msg">{msg}</p>;
  if (!r) return null;
  const line = (k: string, v: string | null | undefined) => v ? <p className="roster-line"><i>{k}:</i> <span dir="auto">{v}</span></p> : null;
  return <article className="plan-week current roster">
    <div className="plan-week-head static"><div><b>اطلاعات کلاس · {displayClassName(r.className)}</b><small>{r.schedule || "روز و ساعت کلاس ثبت نشده است"}</small></div></div>
    <div className="roster-meta">
      {r.program && <p><i>برنامهٔ کلاس:</i> {r.program.name}</p>}
      <p><i>تعداد جلسات برگزارشده:</i> {r.sessionsHeld === null ? "هنوز در سامانه ثبت نمی‌شود" : fa(r.sessionsHeld)}</p>
      <p><i>تعداد قرآن‌آموزان:</i> {fa(r.rows.length)}</p>
    </div>
    <div className="m-members">
      {r.rows.map((m, i) => <details key={i} className="m-member roster-row">
        <summary><b>{m.name}</b><span>{m.registered ? `${fa(m.hefz.daysDone)} روز حفظ ثبت‌شده` : "هنوز وارد سامانه نشده"}</span></summary>
        {line("شماره‌ی تماس", m.phone)}{line("ایمیل", m.email)}{line("کد ملی", m.nationalId)}{line("کد قرآن‌آموز", m.code)}{line("سطح", m.level)}{line("تحصیلات", m.education)}{line("میزان حفظ", m.hifzAmount)}{line("میزان تدبر", m.tadabburAmount)}{line("یادداشت", m.notes)}
        <div className="roster-scores"><i>نمره‌ی آزمون پایان درس:</i>
          {m.scores.length ? m.scores.map((s, j) => <p key={j} className="roster-line">هفتهٔ {fa(s.week)} · {s.lesson}: <b className={s.passed ? "m-full" : ""}>{fa(s.score)} از {fa(s.max)}</b></p>) : <p className="roster-line">هنوز نمره‌ای ثبت نشده است.</p>}
        </div>
      </details>)}
      {!r.rows.length && <p className="empty-state">برای این کلاس هنوز قرآن‌آموزی ثبت نشده است.</p>}
      <p className="plan-hint">این اطلاعات فقط برای استاد همین کلاس و مدیر نمایش داده می‌شود.</p>
    </div>
  </article>;
}

/** Weekly progress per learner for a class. With `fixedClassId` (inside a class) the class picker is hidden. */
export function TeacherPlan({ classes, fixedClassId, onAttach }: { classes: { id: string; name: string }[]; fixedClassId?: string; onAttach?: () => void }) {
  const [classId, setClassId] = useState(fixedClassId || classes[0]?.id || ""), [week, setWeek] = useState<number | null>(null), [data, setData] = useState<Report | null>(null), [msg, setMsg] = useState("");
  useEffect(() => { if (fixedClassId) setClassId(fixedClassId); else if (!classId && classes[0]) setClassId(classes[0].id); }, [classes, classId, fixedClassId]);
  useEffect(() => {
    if (!classId) return;
    call(`/api/plan?classId=${encodeURIComponent(classId)}${week ? "&week=" + week : ""}`).then(d => { setData(d); setMsg(""); }).catch(e => { setData(null); setMsg(e.message); });
  }, [classId, week]);
  const clsLabels = displayClassNames(classes.map(c => c.name));
  return <section className="plan-wrap">
    <div className="plan-toolbar">
      {!fixedClassId && classes.length > 1 && <label>کلاس<select value={classId} onChange={e => { setClassId(e.target.value); setWeek(null); }}>{classes.map((c, i) => <option key={c.id} value={c.id}>{clsLabels[i]}</option>)}</select></label>}
      {data && <label>مشاهدهٔ هفته{data.program && (week ?? data.week.week_number) === data.currentWeek && <span className="adm-badge" style={{ justifySelf: "start" }}>هفتهٔ جاری کلاس</span>}<select value={week ?? data.week.week_number} onChange={e => setWeek(Number(e.target.value))}>{[...data.weeks].reverse().map(w => <option key={w.week_number} value={w.week_number}>هفتهٔ {fa(w.week_number)} · {w.title}</option>)}</select></label>}
    </div>
    {msg && <p className="error-msg">{msg}</p>}
    {data && !fixedClassId && <ClassPosition hasProgram={!!data.program} status={data.program && data.currentWeek == null ? "ended" : undefined} week={data.program && data.currentWeek != null ? { week_number: data.currentWeek, title: data.currentWeekTitle || "" } : null} note={data.positionNote} onAttach={onAttach} />}
    {data?.program && !fixedClassId && <p className="plan-hint">برنامهٔ کلاس: <b>{data.program.name}</b></p>}
    {data && !data.program && <p className="plan-hint">هفته‌های زیر از برنامهٔ عمومی است، چون برنامه‌ای به این کلاس وصل نیست.</p>}
    {data && <article className="plan-week current"><div className="plan-week-head static"><div><b>هفتهٔ {fa(data.week.week_number)} · {data.week.title}</b><small>{pageLabel(data.week)}</small></div></div>
      {!!data.videos?.length && <VideoList videos={data.videos} title="ویدئوهای این هفته" compact />}
      <div className="m-members">
        {data.members.map(m => { const doneNew = m.done.filter(i => data.week.newDays.includes(i)).length, all = doneNew === data.week.newDays.length; return <div key={m.id} className="m-member">
          <div className="m-member-top"><b>{m.name}</b><span className={all ? "m-full" : ""}>{fa(doneNew)} از {fa(data.week.newDays.length)}</span></div>
          <div className="plan-hint">سطح {fa(m.levelNo)} · {m.level} · {fa(m.xp)} امتیاز{m.streak > 1 ? ` · ${fa(m.streak)} روز پیاپی` : ""} · {fa(m.fullDays)} روز کامل</div>
          <div className="m-dots">{data.week.days.map(d => { const wt = m.weekTasks[d.index], full = !!wt && wt.need > 0 && wt.done === wt.need; return <div key={d.index} className={"m-dot" + (full ? " on" : d.future ? " future" : wt && wt.done > 0 ? "" : d.kind === "new" ? " miss" : " rest")}><small>{d.name.slice(0, 1)}</small><b>{d.future ? "–" : wt && wt.need ? `${fa(wt.done)}/${fa(wt.need)}` : "–"}</b></div>; })}</div>
        </div>; })}
        {!data.members.length && <p className="empty-state">هنوز حافظی در این کلاس نیست.</p>}
        <p className="plan-hint">هر روز: کارهای انجام‌شده از کارهای آن روز (حفظ، مرور، استماع، ترجمه) · سبز: روز کامل</p></div></article>}
    {classId && !fixedClassId && <ClassRoster classId={classId} />}
  </section>;
}

/** The «برنامه» tab = the person's OWN plan as a قرآن‌آموز (shown to any person who holds that role; staff tools live under «کلاس‌ها»). */
export function HefzPlan(_props: { user: User; classes: { id: string; name: string }[] }) {
  return <section className="m-plan"><LearnerPlan /></section>;
}
