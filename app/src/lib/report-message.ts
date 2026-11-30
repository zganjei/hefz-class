/** Builds the text a learner sends to her class chat from today's checklist: one line per item, ✅ done / ❌ not done. Items with nothing assigned and not ticked are left out. */
export type ReportItem = { label: string; ranges: string[]; done: boolean };

export function buildReportMessage(dayTitle: string, items: ReportItem[]): string {
  const rows = items.filter(i => i.done || i.ranges.length > 0);
  const lines = rows.map(i => `${i.done ? "✅" : "❌"} ${i.label}`);
  return [`گزارش ${dayTitle}`, ...lines].join("\n");
}
