import { useCallback, useEffect, useRef, useState } from "react";
import { Notice } from "./notice";
import { VideoList, setWatched } from "./videos";
import type { VideoView } from "../lib/video";
import { buildReportMessage } from "../lib/report-message";
import { BADGES, POINTS, TASK_LABELS, type Task } from "../lib/plan-gamify";
import { HEFZ_SPRITE } from "./hefz-sprite";
import { MushafViewer, ReviewItem, qinfo, type MushafTarget } from "./mushaf-viewer";

/**
 * The قرآن‌آموز plan screen, styled like Zeinab's hefz-app (see hefz-theme.css).
 * MIRRORS hefz-app index.html: paintToday() -> TaskCard list, toggle() -> tick(), render() -> header/week strip/progress/badges,
 * playList()/next() -> AudioQueue, confetti()/pop()/toast(). Keep names and logic in sync.
 */
const fa = (n: number | string) => String(n).replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[+d]);
const WD = ["ش", "ی", "د", "س", "چ", "پ", "ج"];
async function call(path: string, body?: unknown, method = "GET") {
  const r = await fetch(path, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({ error: "پاسخ نامعتبر" }));
  if (!r.ok) throw new Error(d.error || "خطا");
  return d;
}
type AudioInfo = { reciter: string; source: string; verses: { n: number; url: string }[] };
type TranslationInfo = { translator: string; source: string; sourceUrl: string; verses: { n: number; text: string; by?: string }[] };
type Item = { key: Task; label: string; ranges: string[]; review?: string[]; basket?: string[]; done: boolean; links?: (string | null)[]; audio?: (AudioInfo | null)[]; translation?: (TranslationInfo | null)[] };
type Level = { index: number; name: string; from: number; next: { name: string; at: number } | null };
type Data = {
  today: string;
  videos?: VideoView[]; program?: { id: string; name: string } | null; week: { week_number: number; title: string } | null;
  day: { index: number; name: string; date: string; jdate: string; kind: string; isClassDay: boolean; isToday: boolean; future: boolean; prev: string | null; next: string | null } | null;
  items: Item[]; strip: { index: number; date: string; classDay: boolean; need: number; done: number }[];
  stats: { xp: number; streak: number; fullDays: number; badges: string[]; level: Level; memorizedDays: number; memorizeDays: number; weekMemorized: number; weekMemorize: number };
};
const I = ({ n }: { n: string }) => <svg className="i3d"><use href={`#i-${n}`} /></svg>;
const ICON: Record<Task, string> = { memorize: "book", review: "cycle", listen: "head", translate: "trans" };
const SUB: Record<Task, string> = { memorize: "حفظ جدید امروز", review: "", listen: "صوت پرهیزگار", translate: "ترجمه‌ی بهرام‌پور" };

function confetti() {
  const c = ["#d9b45a", "#f1d98f", "#2e9e6f", "#bfe3d6", "#fff"];
  for (let i = 0; i < 60; i++) { const e = document.createElement("i"); e.className = "conf"; e.style.left = Math.random() * 100 + "vw"; e.style.background = c[i % 5]; e.style.animationDuration = (1.6 + Math.random() * 1.6) + "s"; e.style.animationDelay = Math.random() * .4 + "s"; document.body.appendChild(e); setTimeout(() => e.remove(), 4000); }
}

/** Plays the verses one after another, each repeated `rep` times (hefz-app playList/next/stop). */
function AudioQueue({ info }: { info: AudioInfo }) {
  const [playing, setPlaying] = useState<number | null>(null), [rep, setRep] = useState(() => [1, 3].includes(Number(localStorage.getItem("rep"))) ? Number(localStorage.getItem("rep")) : 1), [err, setErr] = useState("");
  const au = useRef<HTMLAudioElement | null>(null), queue = useRef<{ n: number; url: string }[]>([]);
  const stop = useCallback(() => { au.current?.pause(); queue.current = []; setPlaying(null); }, []);
  useEffect(() => stop, [stop]);
  const next = useCallback(() => {
    const v = queue.current.shift(); if (!v) { setPlaying(null); return; }
    setPlaying(v.n); const a = au.current ?? (au.current = new Audio()); a.src = v.url; a.onended = next;
    a.play().catch(() => { setErr("پخش صوت ممکن نشد؛ اینترنت را بررسی کنید"); stop(); });
  }, [stop]);
  const play = () => { setErr(""); au.current?.pause(); queue.current = info.verses.flatMap(v => Array.from({ length: rep }, () => v)); next(); };
  return <div>
    <div className="row"><button type="button" className="btn" onClick={() => playing ? stop() : play()}>{playing ? "⏹ توقف" : "▶ پخش"}</button>
      <span style={{ fontSize: 13, color: "var(--mute)" }}>تکرار:</span>
      {[1, 3].map(n => <button type="button" key={n} className={"btn alt" + (rep === n ? " on" : "")} onClick={() => { setRep(n); localStorage.setItem("rep", String(n)); }}>{fa(n)}×</button>)}</div>
    {playing && <div className="lab">آیه‌ی {fa(playing)}</div>}
    {err && <div className="lab" role="alert">{err}</div>}
  </div>;
}

export function LearnerPlan() {
  const [data, setData] = useState<Data | null>(null), [msg, setMsg] = useState(""), [date, setDate] = useState<string | null>(null), [loading, setLoading] = useState(true);
  const [viewer, setViewer] = useState<MushafTarget | null>(null), [toast, setToast] = useState(""), [popup, setPopup] = useState<{ icon: string; title: string; text: string } | null>(null);
  const toastT = useRef<ReturnType<typeof setTimeout>>(undefined);
  const say = (m: string) => { setToast(m); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(""), 2400); };
  const load = useCallback(async () => {
    try { setData(await call("/api/plan?today=1" + (date ? `&date=${date}` : ""))); setMsg(""); } catch (e: any) { setMsg(e.message); } finally { setLoading(false); }
  }, [date]);
  useEffect(() => { void load(); }, [load]);

  const tick = async (it: Item) => {
    if (!data?.week || !data.day || data.day.future) return;
    const next = !it.done, before = data.stats, wasFull = data.items.every(x => x.done);
    const items = data.items.map(x => x.key === it.key ? { ...x, done: next } : x);
    setData({ ...data, items });
    try {
      await call("/api/plan", { weekNumber: data.week.week_number, dayIndex: data.day.index, item: it.key, done: next, programId: data.program?.id ?? null }, "POST"); setMsg("");
      const fresh: Data = await call("/api/plan?today=1" + (date ? `&date=${date}` : "")); setData(fresh);
      const nowFull = fresh.items.every(x => x.done), lv = fresh.stats.level.index > before.level.index, newly = fresh.stats.badges.filter(b => !before.badges.includes(b));
      if (!wasFull && nowFull) { setPopup({ icon: "moon", title: "ماشاءالله، روزتان کامل شد!", text: "+۱۰ امتیاز پاداش" + (fresh.stats.streak > 1 ? ` · ${fa(fresh.stats.streak)} روز پیاپی 🔥` : "") + (lv ? `\nسطح تازه: ${fresh.stats.level.name}` : "") }); confetti(); }
      else if (newly.length) { const b = BADGES.find(x => x.key === newly[0])!; setPopup({ icon: b.icon, title: "نشان تازه: " + b.name, text: b.hint }); confetti(); }
      else if (next) say(`+${fa(POINTS[it.key])} امتیاز ✨`);
    } catch (e: any) { setMsg("تیک ذخیره نشد: " + (e.message || "خطا")); void load(); }
  };
  const watch = async (v: VideoView) => {
    const next = !v.watched;
    setData(d => d && { ...d, videos: (d.videos || []).map(x => x.id === v.id ? { ...x, watched: next } : x) });
    try { await setWatched(v.id, next); setMsg(""); } catch (e: any) { setMsg("ذخیره نشد: " + (e.message || "خطا")); void load(); }
  };
  const [sending, setSending] = useState(false), [sent, setSent] = useState(false);
  useEffect(() => { setSent(false); }, [date]);
  /** Posts today's ✅/❌ report as one message to the learner's own class chat (PR #103). */
  const sendToGroup = async () => {
    if (!data?.day || sending) return;
    setSending(true);
    try {
      const list = await call("/api/class-chat?list=1&own=1");
      const classId: string | undefined = list.chats?.[0]?.classId;
      if (!classId) throw new Error("کلاسی برای ارسال پیدا نشد.");
      await call("/api/class-chat", { classId, text: buildReportMessage(`${data.day.name} ${data.day.jdate}`, data.items) }, "POST");
      setSent(true); setMsg("");
    } catch (e: any) { setMsg("ارسال نشد: " + (e.message || "خطا")); }
    setSending(false);
  };

  if (loading) return <p className="empty-state">در حال بارگذاری…</p>;
  if (!data?.day || !data.week) return <section className="m-plan"><Notice msg={msg} /><p className="empty-state">{data && !data.program ? "برنامه‌ای برای کلاس شما ثبت نشده است." : "امروز برنامه‌ای برای نمایش نیست؛ برنامه‌ی کلاس شما هنوز شروع نشده یا به پایان رسیده است."}</p></section>;
  const { day, stats, items, strip } = data, L = stats.level;
  const doneN = items.filter(i => i.done).length, pct = items.length ? doneN / items.length : 0, C = 2 * Math.PI * 32;
  const weekDate0 = strip[0]?.date;
  const move = (d: string) => setDate(d);
  const addDays = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  return <div className="hp" dir="rtl">
    <div style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: HEFZ_SPRITE }} />
    <header>
      <div className="bism">بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ</div>
      <div className="top"><h1>همراه حفظ<small>{data.program ? data.program.name + " · " : ""}هفته‌ی {fa(data.week.week_number)} · {data.week.title}</small></h1>
        <div className="chips"><div className="chip"><I n="flame" />{fa(stats.streak)} روز</div><div className="chip"><I n="xp" />{fa(stats.xp)}</div></div></div>
      <div className="level"><div className="lvl-top"><span>سطح {fa(L.index + 1)} · {L.name}</span><span>{L.next ? `${fa(L.next.at - stats.xp)} امتیاز تا «${L.next.name}»` : "بالاترین سطح 🌟"}</span></div>
        <div className="bar"><i style={{ width: (L.next ? (stats.xp - L.from) / (L.next.at - L.from) * 100 : 100) + "%" }} /></div></div>
    </header>
    <main>
      <Notice msg={msg} />
      <section className="card"><div className="week">
        <button type="button" className="nav" aria-label="هفته‌ی بعد" disabled={!weekDate0} onClick={() => weekDate0 && move(addDays(weekDate0, 7))}>›</button>
        <div className="days">{strip.map(s => { const cls = ["d", s.date === day.date ? "sel" : "", s.date === data.today ? "today" : "", s.need && s.done === s.need ? "full" : s.done ? "part" : ""].join(" ");
          return <button type="button" key={s.date} className={cls} onClick={() => move(s.date)}><b>{WD[s.index]}{s.classDay ? " ●" : ""}</b><span>{fa(+s.date.slice(8))}</span><em /></button>; })}</div>
        <button type="button" className="nav" aria-label="هفته‌ی قبل" disabled={!weekDate0} onClick={() => weekDate0 && move(addDays(weekDate0, -7))}>‹</button>
      </div></section>

      <section className="card">
        <div className="dayhead"><div className="ring"><svg width="76" height="76"><circle cx="38" cy="38" r="32" fill="none" stroke="#e8e2cf" strokeWidth="7" /><circle cx="38" cy="38" r="32" fill="none" stroke={pct === 1 ? "#2e9e6f" : "#d9b45a"} strokeWidth="7" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} style={{ transition: ".6s" }} /></svg><b>{fa(doneN)}/{fa(items.length)}</b></div>
          <div><h3>{day.isToday ? "برنامه‌ی امروز" : day.future ? "برنامه‌ی روز آینده" : "برنامه‌ی روز گذشته"}</h3><p>{day.name} {day.jdate}{day.isClassDay && <span className="tag" style={{ marginInlineStart: 8 }}>روز کلاس</span>}</p>
            <button type="button" className="btn alt" disabled={day.isToday} onClick={() => setDate(null)}>امروز</button></div></div>
        {day.future && <div className="empty">این روز هنوز نرسیده است؛ فقط می‌توانید برنامه را ببینید.</div>}
        {!!data.videos?.length && <VideoList videos={data.videos} onToggle={v => void watch(v)} compact />}
        {!items.some(i => i.key === "memorize") && <div className="task"><div className="th"><div className="ic"><I n="sprout" /></div><div><strong>امروز حفظ جدید ندارید</strong><small>{day.isClassDay || day.kind === "class" ? "روز کلاس" : "روز مرور"}</small></div></div></div>}
        {items.map(it => {
          const q = it.key === "memorize" && it.ranges[0] ? qinfo(it.ranges[0]) : null;
          return <div key={it.key} className={"task" + (it.done ? " done" : "")}>
            <div className="th"><div className="ic"><I n={ICON[it.key]} /></div><div><strong>{TASK_LABELS[it.key]}</strong>{it.key !== "review" && <small>{it.ranges[0] ? fa(it.ranges[0]) : SUB[it.key]}</small>}</div>
              <button type="button" className="tick" aria-label={TASK_LABELS[it.key]} aria-pressed={it.done} disabled={day.future} onClick={() => void tick(it)}>✓</button></div>
            <div className="tb">
              {it.key === "memorize" && q && <div className="rv"><a href="#" className="pg" onClick={e => { e.preventDefault(); setViewer({ s: q.n, f: q.f, t: q.t }); }}>📖 صفحه‌ی مصحف</a>{it.links?.[0] && <a href={it.links[0]!} target="_blank" rel="noopener noreferrer">quran.com ↗</a>}</div>}
              {it.key === "review" && <>
                {!!it.review?.length && <><div className="lab">مرور نزدیک</div><div className="rv">{it.review.map((x, i) => <ReviewItem key={i} text={x} onOpen={setViewer} />)}</div></>}
                {!!it.basket?.length && <><div className="lab">مرور سبد</div><div className="rv">{it.basket.map((x, i) => <ReviewItem key={i} text={x} onOpen={setViewer} />)}</div></>}
              </>}
              {it.key === "listen" && (it.audio?.[0] ? <AudioQueue info={it.audio[0]} /> : <div className="empty">صوت این محدوده موجود نیست.</div>)}
              {it.key === "translate" && (it.translation?.[0] ? it.translation[0].verses.map(v => <div className="ay" key={v.n}><div className="fa"><span className="num" style={{ margin: "0 0 0 6px" }}>{fa(v.n)}</span>{v.text}{v.by && <small style={{ display: "block", opacity: 0.7 }}>({v.by})</small>}</div></div>) : <div className="empty">ترجمه‌ی این محدوده موجود نیست.</div>)}
            </div>
          </div>;
        })}
        <div className="row"><button type="button" className="btn" disabled={sending || day.future} onClick={() => void sendToGroup()}>{sent ? "ارسال شد ✓ (ارسال دوباره)" : sending ? "در حال ارسال…" : "ارسال در گروه"}</button></div>
      </section>

      <section className="card"><h2>🕌 پیشرفت حفظ</h2>
        <div className="sum"><b>{fa(stats.memorizedDays)}</b><span>از {fa(stats.memorizeDays)} روز حفظ تا امروز</span></div>
        <div className="bar" style={{ background: "#e8e2cf", height: 11 }}><i style={{ width: (stats.memorizeDays ? stats.memorizedDays / stats.memorizeDays * 100 : 0) + "%" }} /></div>
        <div className="sum" style={{ marginTop: 14 }}><b>{fa(stats.weekMemorized)}</b><span>از {fa(stats.weekMemorize)} روز حفظِ این هفته</span></div>
        <div className="bar" style={{ background: "#e8e2cf", height: 11 }}><i style={{ width: (stats.weekMemorize ? stats.weekMemorized / stats.weekMemorize * 100 : 0) + "%" }} /></div>
      </section>

      <section className="card"><h2>🏅 نشان‌ها <span style={{ fontWeight: 400, color: "var(--mute)", fontSize: 12 }}>({fa(stats.badges.length)} از {fa(BADGES.length)})</span></h2>
        <div className="badges">{BADGES.map(b => <div key={b.key} className={"b" + (stats.badges.includes(b.key) ? " on" : "")}><div className="e"><I n={b.icon} /></div><strong>{b.name}</strong><small>{b.hint}</small></div>)}</div>
      </section>
    </main>
    <footer className="scene"><div className="ar">وَرَتِّلِ ٱلْقُرْءَانَ تَرْتِيلًا</div><p>و قرآن را شمرده و آهسته بخوان. (مزمل ۴)</p><small>ترجمه: بهرام‌پور · صوت: پرهیزگار (everyayah.com)</small></footer>
    <div className={"toast" + (toast ? " show" : "")} style={{ visibility: toast ? "visible" : "hidden" }}>{toast}</div>
    {popup && <div className="pop show"><div className="box"><div className="big"><I n={popup.icon} /></div><h3>{popup.title}</h3><p style={{ whiteSpace: "pre-line" }}>{popup.text}</p><button type="button" className="btn" onClick={() => setPopup(null)}>الحمدلله ✨</button></div></div>}
    <MushafViewer target={viewer} onClose={() => setViewer(null)} />
  </div>;
}
