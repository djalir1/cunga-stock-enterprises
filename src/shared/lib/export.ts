// PDF and Excel export for any list or report. The libraries load only when someone exports (keeps the app light).
export interface ExportColumn<T> {
  header: string;
  value: (row: T) => string | number | null | undefined;
  /** Right-align numbers in the PDF */
  numeric?: boolean;
}

export interface ExportOptions<T> {
  title: string;
  subtitle?: string;
  columns: ExportColumn<T>[];
  rows: T[];
  /** File name without extension */
  fileName: string;
  /** Rows printed after the table, e.g. totals */
  summary?: [string, string][];
  company?: string;
}

const LOGO = '/brand/cunga-stock-enterprise-logo.png';
const LOGO_RATIO = 926 / 607;
let logoCache: Promise<string | null> | null = null;
/** The Cunga Stock Enterprise logo as a data URL (fetched once; exports still work without it) */
function logoDataUrl(): Promise<string | null> {
  logoCache ??= fetch(LOGO).then(r => (r.ok ? r.blob() : null)).then(b => (b ? new Promise<string>((res, rej) => {
    const fr = new FileReader(); fr.onload = () => res(fr.result as string); fr.onerror = rej; fr.readAsDataURL(b);
  }) : null)).catch(() => null);
  return logoCache;
}

function save(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export async function exportExcel<T>(o: ExportOptions<T>) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Cunga Stock Enterprise';
  const ws = wb.addWorksheet(o.title.slice(0, 31));
  const logo = await logoDataUrl();
  if (logo) {
    // Logo in the top-left corner, then the title below it
    const id = wb.addImage({ base64: logo, extension: 'png' });
    ws.addImage(id, { tl: { col: 0, row: 0 }, ext: { width: 110, height: 110 / LOGO_RATIO } });
    for (let i = 0; i < 4; i++) ws.addRow([]);
  }
  ws.addRow([o.company ? `${o.company} — ${o.title}` : o.title]).font = { bold: true, size: 14 };
  if (o.subtitle) ws.addRow([o.subtitle]).font = { italic: true, color: { argb: 'FF64748B' } };
  ws.addRow([]);
  const head = ws.addRow(o.columns.map(c => c.header));
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B2A5B' } }; });
  o.rows.forEach(r => ws.addRow(o.columns.map(c => { const v = c.value(r); return v === null || v === undefined ? '' : v; })));
  if (o.summary?.length) { ws.addRow([]); o.summary.forEach(([k, v]) => { ws.addRow([k, v]).font = { bold: true }; }); }
  ws.columns.forEach((col, i) => { col.width = Math.min(48, Math.max(10, o.columns[i]?.header.length ?? 10, ...o.rows.slice(0, 200).map(r => String(o.columns[i]?.value(r) ?? '').length)) + 2); });
  const buf = await wb.xlsx.writeBuffer();
  save(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${o.fileName}.xlsx`);
}

export async function exportPdf<T>(o: ExportOptions<T>) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const landscape = o.columns.length > 6;
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  const logo = await logoDataUrl();
  doc.setFillColor(11, 42, 91);
  doc.rect(0, 0, w, 6, 'F');
  // Header: logo on the left, company / title / period next to it, date on the right
  const logoH = 44; const logoW = logoH * LOGO_RATIO;
  if (logo) doc.addImage(logo, 'PNG', 40, 18, logoW, logoH);
  const x = logo ? 40 + logoW + 14 : 40;
  doc.setFontSize(9); doc.setTextColor(100);
  doc.text(o.company ?? '', x, 30);
  doc.setFontSize(16); doc.setTextColor(11, 42, 91);
  doc.text(o.title, x, 50);
  if (o.subtitle) { doc.setFontSize(10); doc.setTextColor(100); doc.text(o.subtitle, x, 65); }
  doc.setFontSize(8); doc.setTextColor(140);
  doc.text(new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), w - 40, 30, { align: 'right' });
  doc.setDrawColor(226, 232, 240);
  doc.line(40, 74, w - 40, 74);
  autoTable(doc, {
    startY: 86,
    head: [o.columns.map(c => c.header)],
    body: o.rows.map(r => o.columns.map(c => { const v = c.value(r); return v === null || v === undefined ? '' : String(v); })),
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [11, 42, 91], textColor: 255 },
    alternateRowStyles: { fillColor: [245, 247, 250] },
    columnStyles: Object.fromEntries(o.columns.map((c, i) => [i, c.numeric ? { halign: 'right' as const } : {}])),
    didDrawPage: () => {
      const h = doc.internal.pageSize.getHeight();
      doc.setFontSize(8); doc.setTextColor(140);
      doc.text(`Cunga Stock Enterprise · ${new Date().toLocaleString('en-GB')}`, 40, h - 20);
      doc.text(`${doc.getNumberOfPages()}`, w - 50, h - 20);
    },
  });
  if (o.summary?.length) {
    const y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18;
    doc.setFontSize(10); doc.setTextColor(20);
    o.summary.forEach(([k, v], i) => { doc.text(k, 40, y + i * 14); doc.text(v, 260, y + i * 14); });
  }
  doc.save(`${o.fileName}.pdf`);
}
