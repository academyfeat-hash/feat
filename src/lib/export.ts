// Excel / PDF export helpers (libraries are loaded on demand to keep the first load small)
export type ExportRow = Record<string, string | number | null | undefined>;

export async function exportXlsx(filename: string, rows: ExportRow[], sheet = "Report") {
  const XLSX = await import("xlsx");
  const ws = XLSX.utils.json_to_sheet(rows);
  ws["!cols"] = Object.keys(rows[0] ?? {}).map((k) => ({ wch: Math.min(40, Math.max(k.length + 2, ...rows.map((r) => String(r[k] ?? "").length + 2))) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheet.slice(0, 31));
  XLSX.writeFile(wb, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}

export async function exportPdf(filename: string, title: string, rows: ExportRow[], subtitle?: string, landscape = rows[0] ? Object.keys(rows[0]).length > 6 : false) {
  const { default: jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF({ orientation: landscape ? "landscape" : "portrait", unit: "pt", format: "a4" });
  doc.setFontSize(16); doc.setTextColor(11, 37, 69); doc.text("FEAT Sports Academy", 40, 40);
  doc.setFontSize(12); doc.setTextColor(60); doc.text(title, 40, 60);
  if (subtitle) { doc.setFontSize(9); doc.setTextColor(110); doc.text(subtitle, 40, 76); }
  const cols = Object.keys(rows[0] ?? {});
  autoTable(doc, {
    startY: 90, head: [cols], body: rows.map((r) => cols.map((c) => String(r[c] ?? ""))),
    styles: { fontSize: 8, cellPadding: 4 }, headStyles: { fillColor: [11, 37, 69] }, alternateRowStyles: { fillColor: [244, 247, 251] },
    didDrawPage: () => { doc.setFontSize(8); doc.setTextColor(140); doc.text(`Generated ${new Date().toLocaleString("en-GB")}`, 40, doc.internal.pageSize.getHeight() - 20); },
  });
  doc.save(filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}

export async function exportTextPdf(filename: string, title: string, sections: { heading: string; body: string }[], meta?: string) {
  const { default: jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth() - 80; let y = 50;
  const ensure = (h: number) => { if (y + h > doc.internal.pageSize.getHeight() - 50) { doc.addPage(); y = 50; } };
  doc.setFontSize(10); doc.setTextColor(11, 37, 69); doc.text("FEAT SPORTS ACADEMY", 40, y); y += 22;
  doc.setFontSize(17); doc.setTextColor(20); doc.text(doc.splitTextToSize(title, W), 40, y); y += 24;
  if (meta) { doc.setFontSize(9); doc.setTextColor(110); doc.text(meta, 40, y); y += 18; }
  for (const s of sections) {
    ensure(40); doc.setFontSize(11); doc.setTextColor(11, 37, 69); doc.text(s.heading, 40, y); y += 15;
    doc.setFontSize(10); doc.setTextColor(40);
    for (const line of doc.splitTextToSize(s.body || "—", W) as string[]) { ensure(14); doc.text(line, 40, y); y += 13; }
    y += 8;
  }
  doc.save(filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}
