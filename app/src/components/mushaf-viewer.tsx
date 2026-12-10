import { useCallback, useEffect, useRef, useState } from "react";

/**
 * In-app Madani mushaf page viewer (quran.com API v4, QCF v1 page fonts, 604 pages).
 * MIRRORS hefz-app index.html: PV, PAPI, chnames, pfont, pshow, popen and the a.pg click handler. Keep names and logic in sync.
 * Target: a verse range ({s,f,t}: opens the page of s:f and highlights f..t) or a plain page number ({p}).
 */
export type MushafTarget = { s: number; f: number; t: number } | { p: number; rp: number[] };   // rp: every page number of the review item that was tapped (hefz-app PV.rp)
const fa = (n: number | string) => String(n).replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[+d]);
const PAPI = "https://api.quran.com/api/v4";
const BISMILLAH = "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ";
const loaded: Record<number, Promise<unknown> | undefined> = {};
let CHN: Record<number, string> | null = null;
async function chnames() {
  if (CHN) return CHN;
  try { const r = await fetch(`${PAPI}/chapters?language=ar`).then(x => x.json()); CHN = Object.fromEntries(r.chapters.map((c: any) => [c.id, c.name_arabic])); } catch { CHN = {}; }
  return CHN!;
}
function pfont(n: number) {
  const cached = loaded[n]; if (cached) return cached;
  const ff = new FontFace("QCF" + n, `url(https://verses.quran.com/fonts/quran/hafs/v1/woff2/p${n}.woff2)`);
  document.fonts.add(ff);
  return (loaded[n] = ff.load());
}

export function MushafViewer({ target, onClose }: { target: MushafTarget | null; onClose: () => void }) {
  const [page, setPage] = useState(0), [html, setHtml] = useState(""), [msg, setMsg] = useState(""), body = useRef<HTMLDivElement>(null);
  const hl = useRef<{ s: number; f: number; t: number; rp: number[] | null }>({ s: 0, f: 0, t: 0, rp: null });
  const pshow = useCallback(async (n0: number) => {
    const n = Math.max(1, Math.min(604, n0)); setPage(n); setHtml(""); setMsg("در حال بارگذاری صفحه…");
    try {
      const PV = hl.current;
      const [r, , CN] = await Promise.all([fetch(`${PAPI}/verses/by_page/${n}?words=true&word_fields=code_v1,line_number,page_number&mushaf=2&per_page=50`).then(x => x.json()), pfont(n), chnames()]);
      const lines: Record<number, string[]> = {};
      r.verses.forEach((v: any) => { const [sn, vn] = v.verse_key.split(":").map(Number); const hi = (PV.rp && PV.rp.includes(n)) || sn == PV.s && vn >= PV.f && vn <= PV.t; v.words.forEach((w: any) => { (lines[w.line_number] = lines[w.line_number] || []).push(`<span class="w${hi ? " hi" : ""}">${w.code_v1}</span>`); }); });
      const sp: Record<number, string> = {};
      r.verses.forEach((v: any) => {
        const [sn, vn] = v.verse_key.split(":").map(Number); if (vn !== 1 || sn === 1 || sn === 9) return;
        const fl = Math.min(...v.words.map((w: any) => w.line_number));
        if (fl > 1 && !lines[fl - 1]) sp[fl - 1] = `<div class="pl sb">${BISMILLAH}</div>`;
        if (fl >= 2 && !lines[fl - 2] && !sp[fl - 2]) sp[fl - 2] = `<div class="pl sh">سُورَةُ ${CN[sn] || ""}</div>`;
      });
      let h = sp[0] || ""; const cen = n <= 2;
      for (let i = 1; i <= 15; i++) h += sp[i] ? sp[i] : lines[i] ? `<div class="pl${cen ? " c" : ""}" style="font-family:QCF${n}">${lines[i].join("")}</div>` : (cen ? "" : `<div class="pl gap"></div>`);
      setHtml(h); setMsg("");
    } catch { setMsg("بارگذاری نشد. اینترنت را بررسی کنید و دوباره امتحان کنید."); }
  }, []);
  useEffect(() => {   // popen(): a verse range resolves to its page first, a page number opens directly
    if (!target) return;
    if ("p" in target) { hl.current = { s: 0, f: 0, t: 0, rp: target.rp }; void pshow(target.p); return; }
    hl.current = { ...target, rp: null }; setHtml(""); setMsg("در حال بارگذاری صفحه…");
    fetch(`${PAPI}/verses/by_key/${target.s}:${target.f}?mushaf=2`).then(x => x.json()).then(r => pshow(r.verse.page_number)).catch(() => setMsg("بارگذاری نشد. اینترنت را بررسی کنید."));
  }, [target, pshow]);
  useEffect(() => {   // highlight boxes behind the target words, then scroll to them
    const b = body.current; if (!b || !html) return;
    b.querySelectorAll<HTMLElement>(".pl").forEach(l => {
      const ws = l.querySelectorAll<HTMLElement>(".hi"); if (!ws.length) return;
      const lr = l.getBoundingClientRect(); let a = 1e9, z = -1e9;
      ws.forEach(w => { const q = w.getBoundingClientRect(); a = Math.min(a, q.left); z = Math.max(z, q.right); });
      const d = document.createElement("div"); d.className = "hb"; d.style.left = (a - lr.left - 4) + "px"; d.style.width = (z - a + 8) + "px"; l.prepend(d);
    });
    b.querySelector(".hb")?.scrollIntoView({ block: "center" });
  }, [html]);
  const rp = target && "p" in target ? target.rp : null;
  if (!target) return null;
  // قبلی on the right, بعدی on the left (RTL order, as in hefz-app)
  return <div className="mv"><div id="pgv" className="on" role="dialog" aria-label="صفحه‌ی مصحف" onClick={e => { if (e.target === e.currentTarget) onClose(); }}><div id="pgbox">
    <div id="pgbar"><button type="button" onClick={() => void pshow(page - 1)}>▶ قبلی</button><b>{page ? "صفحه " + fa(page) + (rp?.includes(page) ? " · مرور" : "") : ""}</b><button type="button" onClick={() => void pshow(page + 1)}>بعدی ◀</button><button type="button" onClick={onClose} aria-label="بستن">✕</button></div>
    {msg ? <div className="pmsg">{msg}</div> : <div id="pgbody" ref={body} dangerouslySetInnerHTML={{ __html: html }} />}
  </div></div></div>;
}

/** The tappable parts of a review/basket item (hefz-app rv() + qinfo()): a verse range -> viewer link; «صفحه N / صفحات N و M» -> one link per page number; anything else plain text. */
const SURA: Record<string, number> = { "احزاب": 33, "انفال": 8, "جمعه": 62, "حجرات": 49, "حشر": 59, "صف": 61, "فتح": 48, "محمد": 47, "ممتحنه": 60, "منافقون": 63, "عمران": 3, "توبه": 9 };
const dg = (t: string) => String(t).replace(/[۰-۹]/g, c => String("۰۱۲۳۴۵۶۷۸۹".indexOf(c)));
export function qinfo(x: string): { n: number; f: number; t: number } | null {
  const m = x.match(/سوره\s+(\S+)/); const n = m && SURA[m[1]]; if (!n) return null;
  const r = dg(x).match(/(\d+)(?:\s*تا\s*(\d+))?/);
  return { n, f: r ? +r[1] : 1, t: r ? (r[2] ? +r[2] : +r[1]) : 999 };
}
export function ReviewItem({ text, onOpen }: { text: string; onOpen: (t: MushafTarget) => void }) {
  const q = qinfo(text);
  if (q) return <a href={`https://quran.com/${q.n}/${q.f}${q.t != q.f && q.t < 999 ? "-" + q.t : ""}`} className="pg" onClick={e => { e.preventDefault(); onOpen({ s: q.n, f: q.f, t: q.t }); }}>📖 {text}</a>;
  if (/صفحه|صفحات/.test(text)) {
    const parts = text.split(/([۰-۹]+)/);
    return <span>📖 {parts.map((p, i) => /^[۰-۹]+$/.test(p) ? <a key={i} href="#" className="pg" onClick={e => { e.preventDefault(); onOpen({ p: +dg(p), rp: parts.filter(x => /^[۰-۹]+$/.test(x)).map(x => +dg(x)) }); }}>{p}</a> : p)}</span>;
  }
  return <span>{text}</span>;
}
