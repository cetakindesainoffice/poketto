import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatIDR } from '@poketto/db';
import {
  formatPercentID,
  type ReportCategoryRow,
  type ReportData,
} from './report';

type RGB = [number, number, number];

const COLORS = {
  plum: [74, 37, 69] as RGB,
  plumDeep: [59, 30, 56] as RGB,
  accent: [125, 78, 120] as RGB,
  accentSoft: [241, 230, 239] as RGB,
  canvas: [250, 248, 249] as RGB,
  cardSoft: [243, 238, 239] as RGB,
  line: [232, 224, 228] as RGB,
  ink: [24, 20, 24] as RGB,
  ink2: [102, 94, 102] as RGB,
  ink3: [122, 113, 122] as RGB,
  mint: [43, 168, 138] as RGB,
  mintText: [31, 122, 101] as RGB,
  mintSoft: [226, 243, 238] as RGB,
  rose: [200, 75, 99] as RGB,
  roseSoft: [251, 231, 235] as RGB,
  white: [255, 255, 255] as RGB,
};

const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const MARGIN_X = 14;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
const FOOTER_LINE_Y = 287;
const CONTINUATION_TOP_Y = 24;

/**
 * jsPDF's built-in Helvetica uses WinAnsi encoding. Normalise common
 * typographic characters and drop anything outside that repertoire (emoji,
 * CJK, etc.) so user-entered notes never garble the report.
 */
export function pdfSafeText(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2018\u2019\u201A\u2039\u203A]/g, "'")
    .replace(/[\u201C\u201D\u201E\u00AB\u00BB]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '')
    .replace(/[ \t]+\n/g, '\n');
}

function getFinalY(doc: jsPDF, fallback: number): number {
  const last = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  return typeof last?.finalY === 'number' ? last.finalY : fallback;
}

function ensureSpace(doc: jsPDF, y: number, needed: number): number {
  if (y + needed > PAGE_HEIGHT - 20) {
    doc.addPage();
    return CONTINUATION_TOP_Y;
  }
  return y;
}

function drawFitText(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  baseSize: number,
  align: 'left' | 'right',
  minSize = 6.5,
): void {
  let size = baseSize;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(size);
  while (size > minSize && doc.getTextWidth(text) > maxWidth) {
    size -= 0.5;
    doc.setFontSize(size);
  }
  doc.text(text, x, y, { align });
}

function drawCover(doc: jsPDF, report: ReportData): void {
  doc.setFillColor(...COLORS.plum);
  doc.rect(0, 0, PAGE_WIDTH, 35, 'F');

  // Subtle editorial rings in the top-right corner.
  doc.setDrawColor(...COLORS.accent);
  doc.setLineWidth(0.35);
  doc.circle(PAGE_WIDTH - 8, 2, 15, 'S');
  doc.circle(PAGE_WIDTH - 8, 2, 23, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLORS.accentSoft);
  doc.setCharSpace(1.2);
  doc.text('POKETTO', MARGIN_X, 10);
  doc.setCharSpace(0);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.setTextColor(...COLORS.white);
  doc.text('Laporan Keuangan', MARGIN_X, 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.accentSoft);
  doc.text(pdfSafeText(`${report.profileName} · ${report.walletName}`), MARGIN_X, 27, {
    maxWidth: 105,
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...COLORS.accentSoft);
  doc.setCharSpace(0.8);
  doc.text('CAKUPAN DATA', PAGE_WIDTH - MARGIN_X, 10, { align: 'right' });
  doc.setCharSpace(0);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLORS.white);
  doc.text(pdfSafeText(report.coverageLabel), PAGE_WIDTH - MARGIN_X, 16, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLORS.accentSoft);
  doc.text(`Dibuat ${pdfSafeText(report.generatedAtLabel)}`, PAGE_WIDTH - MARGIN_X, 22.5, {
    align: 'right',
  });
  doc.text(`Zona waktu: ${pdfSafeText(report.timezone)}`, PAGE_WIDTH - MARGIN_X, 27, {
    align: 'right',
  });
}

function drawSummaryCards(doc: jsPDF, report: ReportData): void {
  const top = 42;
  const height = 22;
  const gap = 3;
  const width = (CONTENT_WIDTH - gap * 3) / 4;
  const cards: Array<{
    label: string;
    value: string;
    background: RGB;
    valueColor: RGB;
    labelColor: RGB;
  }> = [
    {
      label: 'Pemasukan',
      value: formatIDR(report.incomeTotalIdr),
      background: COLORS.mintSoft,
      valueColor: COLORS.mintText,
      labelColor: COLORS.mintText,
    },
    {
      label: 'Pengeluaran',
      value: formatIDR(report.expenseTotalIdr),
      background: COLORS.roseSoft,
      valueColor: COLORS.rose,
      labelColor: COLORS.rose,
    },
    {
      label: 'Arus Kas',
      value: formatIDR(report.netTotalIdr, { sign: report.netTotalIdr > 0 }),
      background: COLORS.cardSoft,
      valueColor: report.netTotalIdr < 0 ? COLORS.rose : COLORS.ink,
      labelColor: COLORS.ink2,
    },
    {
      label: 'Saldo Utama',
      value: formatIDR(report.currentBalanceIdr),
      background: COLORS.accentSoft,
      valueColor: COLORS.plum,
      labelColor: COLORS.plum,
    },
  ];

  cards.forEach((card, index) => {
    const x = MARGIN_X + index * (width + gap);
    doc.setFillColor(...card.background);
    doc.roundedRect(x, top, width, height, 2.5, 2.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...card.labelColor);
    doc.text(pdfSafeText(card.label), x + 3.2, top + 6.8);

    doc.setTextColor(...card.valueColor);
    drawFitText(
      doc,
      pdfSafeText(card.value),
      x + width - 3.2,
      top + 16,
      width - 6.4,
      10.5,
      'right',
    );
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLORS.ink3);
  const captionY = top + height + 5.5;
  doc.text(
    pdfSafeText(
      `${report.transactionCount} transaksi aktif · Saldo awal ${formatIDR(report.openingBalanceIdr)}`,
    ),
    MARGIN_X,
    captionY,
  );
  doc.text(`Zona waktu: ${pdfSafeText(report.timezone)}`, PAGE_WIDTH - MARGIN_X, captionY, {
    align: 'right',
  });
}

function drawCategoryTable(
  doc: jsPDF,
  y: number,
  title: string,
  dotColor: RGB,
  entries: readonly ReportCategoryRow[],
  total: number,
  totalLabel: string,
): number {
  // Section subtitle with colour dot.
  doc.setFillColor(...dotColor);
  doc.circle(MARGIN_X + 1.1, y - 1.15, 1.05, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLORS.ink);
  doc.text(title, MARGIN_X + 3.6, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLORS.ink3);
  doc.text(
    entries.length === 0 ? 'Tidak ada data' : `${entries.length} kategori`,
    PAGE_WIDTH - MARGIN_X,
    y,
    { align: 'right' },
  );

  const hasRows = entries.length > 0;
  const body = hasRows
    ? entries.map((entry) => [
        pdfSafeText(entry.name),
        formatIDR(entry.total),
        String(entry.count),
        formatPercentID(entry.share),
      ])
    : [
        [
          {
            content: `Belum ada ${title.toLowerCase()} pada data ini.`,
            colSpan: 4,
            styles: { textColor: COLORS.ink3, fontStyle: 'italic' as const, halign: 'left' as const },
          },
        ],
      ];
  const count = entries.reduce((sum, entry) => sum + entry.count, 0);
  const foot = hasRows
    ? [
        [
          { content: totalLabel, styles: { halign: 'left' as const } },
          formatIDR(total),
          String(count),
          formatPercentID(1),
        ],
      ]
    : undefined;

  const startY = y + 2;
  autoTable(doc, {
    startY,
    margin: { top: CONTINUATION_TOP_Y, right: MARGIN_X, bottom: 17, left: MARGIN_X },
    tableWidth: CONTENT_WIDTH,
    head: [['Kategori', 'Total (IDR)', 'Transaksi', 'Porsi']],
    body,
    foot,
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    theme: 'plain',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      textColor: COLORS.ink,
      cellPadding: { top: 2, bottom: 2, left: 2.5, right: 2.5 },
      overflow: 'linebreak',
      valign: 'middle',
      lineColor: COLORS.line,
      lineWidth: { bottom: 0.15, top: 0, left: 0, right: 0 },
    },
    headStyles: {
      fillColor: COLORS.plum,
      textColor: COLORS.white,
      fontStyle: 'bold',
      fontSize: 7.5,
      lineWidth: 0,
    },
    alternateRowStyles: { fillColor: COLORS.canvas },
    footStyles: {
      fillColor: COLORS.accentSoft,
      textColor: COLORS.plum,
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 86 },
      1: { cellWidth: 40, halign: 'right' },
      2: { cellWidth: 24, halign: 'right' },
      3: { cellWidth: 32, halign: 'right' },
    },
  });

  return getFinalY(doc, startY + 12);
}

function drawTransactionsTable(doc: jsPDF, startY: number, report: ReportData): void {
  const hasRows = report.transactions.length > 0;
  const body = hasRows
    ? report.transactions.map((tx) => {
        const isIncome = tx.type === 'income';
        return [
          pdfSafeText(tx.dateLabel),
          pdfSafeText(tx.timeLabel),
          {
            content: pdfSafeText(tx.typeLabel),
            styles: { textColor: isIncome ? COLORS.mintText : COLORS.rose },
          },
          pdfSafeText(tx.categoryName),
          pdfSafeText(tx.note),
          {
            content: pdfSafeText(tx.signedAmountLabel),
            styles: {
              textColor: isIncome ? COLORS.mintText : COLORS.rose,
              fontStyle: 'bold' as const,
            },
          },
        ];
      })
    : [
        [
          {
            content: 'Belum ada transaksi aktif.',
            colSpan: 6,
            styles: { textColor: COLORS.ink3, fontStyle: 'italic' as const, halign: 'left' as const },
          },
        ],
      ];

  autoTable(doc, {
    startY,
    margin: { top: CONTINUATION_TOP_Y, right: MARGIN_X, bottom: 17, left: MARGIN_X },
    tableWidth: CONTENT_WIDTH,
    head: [['Tanggal', 'Waktu', 'Tipe', 'Kategori', 'Catatan', 'Nominal (IDR)']],
    body,
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    theme: 'plain',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      textColor: COLORS.ink,
      cellPadding: { top: 2.1, bottom: 2.1, left: 2.5, right: 2.5 },
      overflow: 'linebreak',
      valign: 'middle',
      lineColor: COLORS.line,
      lineWidth: { bottom: 0.15, top: 0, left: 0, right: 0 },
    },
    headStyles: {
      fillColor: COLORS.plum,
      textColor: COLORS.white,
      fontStyle: 'bold',
      fontSize: 7.5,
      lineWidth: 0,
    },
    alternateRowStyles: { fillColor: COLORS.canvas },
    columnStyles: {
      0: { cellWidth: 27 },
      1: { cellWidth: 15, halign: 'center' },
      2: { cellWidth: 24 },
      3: { cellWidth: 34 },
      4: { cellWidth: 52 },
      5: { cellWidth: 30, halign: 'right' },
    },
  });
}

function drawPageChrome(doc: jsPDF, report: ReportData): void {
  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);

    if (page > 1) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...COLORS.ink3);
      doc.text('Poketto · Laporan Keuangan', MARGIN_X, 10);
      doc.text(
        pdfSafeText(`${report.profileName} · ${report.coverageLabel}`),
        PAGE_WIDTH - MARGIN_X,
        10,
        { align: 'right' },
      );
      doc.setDrawColor(...COLORS.line);
      doc.setLineWidth(0.2);
      doc.line(MARGIN_X, 12, PAGE_WIDTH - MARGIN_X, 12);
    }

    doc.setDrawColor(...COLORS.line);
    doc.setLineWidth(0.2);
    doc.line(MARGIN_X, FOOTER_LINE_Y, PAGE_WIDTH - MARGIN_X, FOOTER_LINE_Y);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.ink3);
    doc.text('Dibuat dengan Poketto · Semua nominal dalam Rupiah (IDR)', MARGIN_X, FOOTER_LINE_Y + 4.5);
    doc.text(`Halaman ${page} dari ${pageCount}`, PAGE_WIDTH - MARGIN_X, FOOTER_LINE_Y + 4.5, {
      align: 'right',
    });
  }
  doc.setPage(1);
}

/** Builds the multi-page A4 PDF report. Exported for tests and previews. */
export function createPdfDocument(report: ReportData): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  doc.setProperties({
    title: 'Laporan Keuangan Poketto',
    subject: pdfSafeText(`Laporan keuangan ${report.profileName}`),
    author: 'Poketto',
    creator: 'Poketto',
  });

  drawCover(doc, report);
  drawSummaryCards(doc, report);

  // ----- Rincian per Kategori -----
  let y = 78;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...COLORS.ink);
  doc.text('Rincian per Kategori', MARGIN_X, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLORS.ink3);
  doc.text('Berdasarkan seluruh transaksi aktif', PAGE_WIDTH - MARGIN_X, y, { align: 'right' });

  y += 5;
  y = ensureSpace(doc, y, 40);
  y = drawCategoryTable(
    doc,
    y,
    'Pengeluaran',
    COLORS.rose,
    report.expenseByCategory,
    report.expenseTotalIdr,
    'Total Pengeluaran',
  );

  y += 7;
  y = ensureSpace(doc, y, 40);
  y = drawCategoryTable(
    doc,
    y,
    'Pemasukan',
    COLORS.mint,
    report.incomeByCategory,
    report.incomeTotalIdr,
    'Total Pemasukan',
  );

  // ----- Daftar Transaksi -----
  y += 8;
  y = ensureSpace(doc, y, 48);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...COLORS.ink);
  doc.text('Daftar Transaksi', MARGIN_X, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLORS.ink3);
  doc.text(
    report.transactionCount === 0
      ? 'Belum ada transaksi'
      : `${report.transactionCount} transaksi`,
    PAGE_WIDTH - MARGIN_X,
    y,
    { align: 'right' },
  );

  drawTransactionsTable(doc, y + 3.5, report);
  drawPageChrome(doc, report);

  return doc;
}

/** Generates the PDF report as a Blob (works offline, no server needed). */
export function createPdfBlob(report: ReportData): Blob {
  return createPdfDocument(report).output('blob');
}
