import { useEffect, useState } from "react";

const fa = (n: number | string) => String(n).replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
const sc = (s: number, m: number | null) => fa(s) + (m ? "/" + fa(m) : "");
async function get(path: string) {
  const r = await fetch(path), d = await r.json().catch(() => ({ error: "پاسخ نامعتبر بود." }));
  if (!r.ok) throw new Error(d.error || "خطا");
  return d;
}
/** The entry year is part of the class name («… ورودی ۱۴۰۵»); split it off for its own column. */
const splitName = (name: string) => { const m = name.match(/\s*ورودی\s*([0-9۰-۹]{4})\s*$/); return m ? { base: name.slice(0, m.index).trim(), year: m[1] } : { base: name, year: "" }; };

type Row = { cls: string; year: string; name: string; scores: string };
/** Online classes as one table: class name · entry year · learner · grades (one row per active learner). Staff only (the API checks). */
export function OnlineTable({ classes }: { classes: { id: string; name: string }[] }) {
  const [rows, setRows] = useState<Row[] | null>(null), [err, setErr] = useState("");
  const key = classes.map(c => c.id).join(",");
  useEffect(() => {
    let off = false; setRows(null); setErr("");
    (async () => {
      const out: Row[] = [];
      for (const c of classes) {
        const d = await get("/api/class-sheet?classId=" + encodeURIComponent(c.id)), { base, year } = splitName(d.name || c.name);
        const act = d.active || [];
        if (!act.length) out.push({ cls: base, year, name: "—", scores: "" });
        for (const l of act) out.push({ cls: base, year, name: l.name, scores: [...(l.digital || []).map((x: any) => `${x.title}: ${sc(x.score, x.max)}`), ...(l.manual || []).map((x: any) => `${x.title}: ${sc(x.score, x.max)}`)].join(" · ") });
      }
      if (!off) setRows(out);
    })().catch(e => { if (!off) setErr(e.message); });
    return () => { off = true; };
  }, [key]);
  if (err) return <p className="error-msg" role="alert">{err}</p>;
  if (!rows) return <p className="empty-state">در حال بارگذاری…</p>;
  if (!rows.length) return <p className="empty-state">کلاس آنلاینی نیست.</p>;
  return <div className="reg-table-wrap"><table className="reg-table"><thead><tr><th>اسم کلاس</th><th>سال ورود</th><th>قرآن‌آموز</th><th>نمرات</th></tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i}><td>{r.cls}</td><td>{r.year ? fa(r.year) : "—"}</td><td>{r.name}</td><td>{r.scores || "—"}</td></tr>)}</tbody></table></div>;
}
