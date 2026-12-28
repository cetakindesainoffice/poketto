import writeXlsxFile, {
  type CellObject,
  type Row,
  type Sheet,
} from 'write-excel-file/browser';
import type { ReportCategoryRow, ReportData } from './report';

type FileContent = Blob | File | ArrayBuffer;
export type ExcelSheet = Sheet<FileContent>;

const COLOR = {
  plum: '#4A2545',
  accent: '#7D4E78',
  accentSoft: '#F1E6EF',
  canvas: '#FAF8F9',
  cardSoft: '#F3EEEF',
  line: '#E8E0E4',
  ink: '#181418',
  ink2: '#665E66',
  ink3: '#7A717A',
  mintText: '#1F7A65',
  rose: '#C84B63',
  white: '#FFFFFF',
} as const;

const INT_FORMAT = '#,##0;[Red]-#,##0';
const PERCENT_FORMAT = '0.0%';
const SUMMARY_COLUMNS = 4;
const TRANSACTION_COLUMNS = 7;

function blankRow(columns: number, height: number): Row {
  const row: Row = [{ value: '', height }];
  for (let i = 1; i < columns; i += 1) row.push(null);
  return row;
}

function spanningCell(value: string, columns: number): Row {
  const row: Row = [{ value, columnSpan: columns }, null];
  for (let i = 2; i < columns; i += 1) row.push(null);
  return row;
}

function sectionHeader(title: string): Row {
  return [
    {
      value: title,
      columnSpan: SUMMARY_COLUMNS,
      fontWeight: 'bold',
      fontSize: 11,
      textColor: COLOR.plum,
      backgroundColor: COLOR.accentSoft,
      alignVertical: 'center',
      height: 24,
      indent: 1,
    },
    null,
    null,
    null,
  ];
}

function metaRow(label: string, value: string): Row {
  return [
    {
      value: label,
      fontWeight: 'bold',
      fontSize: 10,
      textColor: COLOR.ink2,
      alignVertical: 'center',
      height: 20,
      indent: 1,
    },
    {
      value,
      columnSpan: 3,
      fontSize: 10,
      textColor: COLOR.ink,
      alignVertical: 'center',
      height: 20,
      indent: 1,
    },
    null,
    null,
  ];
}

function summaryHead(): Row {
  const base = {
    fontWeight: 'bold' as const,
    fontSize: 10,
    textColor: COLOR.white,
    backgroundColor: COLOR.plum,
    alignVertical: 'center' as const,
    height: 22,
    indent: 1,
  };
  return [
    { ...base, value: 'Keterangan' },
    { ...base, value: 'Nominal (IDR)', columnSpan: 3, align: 'right' },
    null,
    null,
  ];
}

function summaryRow(
  label: string,
  value: number,
  options: { color?: string; labelColor?: string; fill?: string; bold?: boolean } = {},
): Row {
  const bold = options.bold === true;
  const shared = {
    fontSize: 10.5,
    fontWeight: (bold ? 'bold' : undefined) as 'bold' | undefined,
    backgroundColor: options.fill,
    alignVertical: 'center' as const,
    height: 21,
    indent: 1,
  };
  return [
    { ...shared, value: label, textColor: options.labelColor ?? COLOR.ink },
    {
      ...shared,
      value,
      columnSpan: 3,
      align: 'right',
      format: INT_FORMAT,
      textColor: options.color ?? COLOR.ink,
    },
    null,
    null,
  ];
}

function summaryTextRow(label: string, value: string): Row {
  return [
    {
      value: label,
      fontSize: 10.5,
      textColor: COLOR.ink,
      alignVertical: 'center',
      height: 21,
      indent: 1,
    },
    {
      value,
      columnSpan: 3,
      align: 'right',
      fontSize: 10.5,
      textColor: COLOR.ink2,
      alignVertical: 'center',
      height: 21,
      indent: 1,
    },
    null,
    null,
  ];
}

function categorySection(
  title: string,
  rowsData: readonly ReportCategoryRow[],
  total: number,
  totalLabel: string,
): Row[] {
  const rows: Row[] = [sectionHeader(title)];

  const headBase = {
    fontWeight: 'bold' as const,
    fontSize: 10,
    textColor: COLOR.white,
    backgroundColor: COLOR.plum,
    alignVertical: 'center' as const,
    height: 22,
    indent: 1,
  };
  rows.push([
    { ...headBase, value: 'Kategori' },
    { ...headBase, value: 'Total (IDR)', align: 'right' },
    { ...headBase, value: 'Transaksi', align: 'right' },
    { ...headBase, value: 'Porsi', align: 'right' },
  ]);

  if (rowsData.length === 0) {
    rows.push(
      spanningCell(
        title.toLowerCase().includes('pengeluaran')
          ? 'Belum ada pengeluaran pada data ini.'
          : 'Belum ada pemasukan pada data ini.',
        SUMMARY_COLUMNS,
      ).map((cell, index) =>
        index === 0 && cell && typeof cell === 'object'
          ? {
              ...cell,
              fontStyle: 'italic' as const,
              fontSize: 10,
              textColor: COLOR.ink3,
              alignVertical: 'center' as const,
              height: 21,
              indent: 1,
            }
          : cell,
      ),
    );
    return rows;
  }

  rowsData.forEach((entry, index) => {
    const fill = index % 2 === 1 ? COLOR.canvas : undefined;
    const nameLines = Math.max(1, Math.ceil(entry.name.length / 32));
    const height = Math.max(19, nameLines * 14 + 4);
    const shared = {
      fontSize: 10.5,
      backgroundColor: fill,
      alignVertical: 'center' as const,
      height,
      indent: 1,
    };
    rows.push([
      { ...shared, value: entry.name, textColor: COLOR.ink, wrap: true },
      {
        ...shared,
        value: entry.total,
        format: INT_FORMAT,
        align: 'right',
        textColor: COLOR.ink,
      },
      {
        ...shared,
        value: entry.count,
        format: INT_FORMAT,
        align: 'right',
        textColor: COLOR.ink2,
      },
      {
        ...shared,
        value: entry.share,
        format: PERCENT_FORMAT,
        align: 'right',
        textColor: COLOR.ink2,
      },
    ]);
  });

  const count = rowsData.reduce((sum, entry) => sum + entry.count, 0);
  const foot = {
    fontWeight: 'bold' as const,
    fontSize: 10.5,
    textColor: COLOR.plum,
    backgroundColor: COLOR.cardSoft,
    alignVertical: 'center' as const,
    height: 22,
    indent: 1,
    topBorderColor: COLOR.plum,
    topBorderStyle: 'thin' as const,
  };
  rows.push([
    { ...foot, value: totalLabel },
    { ...foot, value: total, format: INT_FORMAT, align: 'right' },
    { ...foot, value: count, format: INT_FORMAT, align: 'right' },
    { ...foot, value: 1, format: PERCENT_FORMAT, align: 'right' },
  ]);

  return rows;
}

function buildSummarySheet(report: ReportData): Row[] {
  const rows: Row[] = [];

  rows.push(
    spanningCell('Laporan Keuangan Poketto', SUMMARY_COLUMNS).map((cell, index) =>
      index === 0 && cell && typeof cell === 'object'
        ? {
            ...cell,
            fontWeight: 'bold' as const,
            fontSize: 16,
            textColor: COLOR.white,
            backgroundColor: COLOR.plum,
            alignVertical: 'center' as const,
            height: 34,
            indent: 1,
          }
        : cell,
    ),
  );
  rows.push(metaRow('Profil', report.profileName));
  rows.push(metaRow('Dompet', report.walletName));
  rows.push(metaRow('Cakupan Data', report.coverageLabel));
  rows.push(metaRow('Dibuat', `${report.generatedAtLabel} · ${report.timezone}`));
  rows.push(blankRow(SUMMARY_COLUMNS, 8));

  rows.push(sectionHeader('Ringkasan'));
  rows.push(summaryHead());
  rows.push(summaryRow('Saldo Awal', report.openingBalanceIdr));
  rows.push(summaryRow('Total Pemasukan', report.incomeTotalIdr, { color: COLOR.mintText }));
  rows.push(summaryRow('Total Pengeluaran', report.expenseTotalIdr, { color: COLOR.rose }));
  rows.push(
    summaryRow('Arus Kas Bersih', report.netTotalIdr, {
      bold: true,
      color: report.netTotalIdr < 0 ? COLOR.rose : COLOR.ink,
    }),
  );
  rows.push(
    summaryRow('Saldo Utama Saat Ini', report.currentBalanceIdr, {
      bold: true,
      fill: COLOR.accentSoft,
      labelColor: COLOR.plum,
      color: COLOR.plum,
    }),
  );
  rows.push(summaryTextRow('Jumlah Transaksi', `${report.transactionCount} transaksi`));
  rows.push(blankRow(SUMMARY_COLUMNS, 8));

  rows.push(
    ...categorySection(
      'Pengeluaran per Kategori',
      report.expenseByCategory,
      report.expenseTotalIdr,
      'Total Pengeluaran',
    ),
  );
  rows.push(blankRow(SUMMARY_COLUMNS, 8));
  rows.push(
    ...categorySection(
      'Pemasukan per Kategori',
      report.incomeByCategory,
      report.incomeTotalIdr,
      'Total Pemasukan',
    ),
  );
  rows.push(blankRow(SUMMARY_COLUMNS, 8));

  rows.push(
    spanningCell('Dibuat oleh Poketto. Semua nominal dalam Rupiah (IDR).', SUMMARY_COLUMNS).map(
      (cell, index) =>
        index === 0 && cell && typeof cell === 'object'
          ? {
              ...cell,
              fontStyle: 'italic' as const,
              fontSize: 9,
              textColor: COLOR.ink3,
              alignVertical: 'center' as const,
              height: 18,
              indent: 1,
            }
          : cell,
    ),
  );

  return rows;
}

function transactionHeadCell(
  value: string,
  align: 'left' | 'center' | 'right',
): CellObject {
  return {
    value,
    fontWeight: 'bold',
    fontSize: 10,
    textColor: COLOR.white,
    backgroundColor: COLOR.plum,
    align,
    alignVertical: 'center',
    height: 26,
    wrap: true,
    indent: 1,
  };
}

function buildTransactionsSheet(report: ReportData): Row[] {
  const rows: Row[] = [
    [
      transactionHeadCell('Tanggal', 'left'),
      transactionHeadCell('Waktu', 'center'),
      transactionHeadCell('Tipe', 'left'),
      transactionHeadCell('Kategori', 'left'),
      transactionHeadCell('Catatan', 'left'),
      transactionHeadCell('Pemasukan (IDR)', 'right'),
      transactionHeadCell('Pengeluaran (IDR)', 'right'),
    ],
  ];

  if (report.transactions.length === 0) {
    rows.push(
      spanningCell('Belum ada transaksi aktif.', TRANSACTION_COLUMNS).map((cell, index) =>
        index === 0 && cell && typeof cell === 'object'
          ? {
              ...cell,
              fontStyle: 'italic' as const,
              fontSize: 10.5,
              textColor: COLOR.ink3,
              alignVertical: 'center' as const,
              height: 26,
              indent: 1,
            }
          : cell,
      ),
    );
    return rows;
  }

  report.transactions.forEach((tx, index) => {
    const fill = index % 2 === 1 ? COLOR.canvas : undefined;
    const noteLines = Math.max(1, Math.ceil(tx.note.length / 50));
    const categoryLines = Math.max(1, Math.ceil(tx.categoryName.length / 24));
    const height = Math.max(19, Math.max(noteLines, categoryLines) * 14 + 4);
    const shared = {
      fontSize: 10.5,
      backgroundColor: fill,
      alignVertical: 'center' as const,
      height,
      indent: 1,
    };
    const isIncome = tx.type === 'income';

    rows.push([
      { ...shared, value: tx.dateLabel, textColor: COLOR.ink, wrap: false },
      { ...shared, value: tx.timeLabel, textColor: COLOR.ink2, align: 'center', wrap: false },
      {
        ...shared,
        value: tx.typeLabel,
        textColor: isIncome ? COLOR.mintText : COLOR.rose,
        wrap: false,
      },
      { ...shared, value: tx.categoryName, textColor: COLOR.ink, wrap: true },
      { ...shared, value: tx.note, textColor: COLOR.ink2, wrap: true },
      isIncome
        ? {
            ...shared,
            value: tx.amountIdr,
            format: INT_FORMAT,
            align: 'right' as const,
            textColor: COLOR.mintText,
          }
        : { ...shared, value: undefined, backgroundColor: fill },
      isIncome
        ? { ...shared, value: undefined, backgroundColor: fill }
        : {
            ...shared,
            value: tx.amountIdr,
            format: INT_FORMAT,
            align: 'right' as const,
            textColor: COLOR.rose,
          },
    ]);
  });

  const totalCell = {
    fontWeight: 'bold' as const,
    fontSize: 10.5,
    backgroundColor: COLOR.cardSoft,
    alignVertical: 'center' as const,
    height: 24,
    indent: 1,
    topBorderColor: COLOR.plum,
    topBorderStyle: 'thin' as const,
  };
  rows.push([
    { ...totalCell, value: 'Total', columnSpan: 5, textColor: COLOR.plum },
    null,
    null,
    null,
    null,
    {
      ...totalCell,
      value: report.incomeTotalIdr,
      format: INT_FORMAT,
      align: 'right',
      textColor: COLOR.mintText,
    },
    {
      ...totalCell,
      value: report.expenseTotalIdr,
      format: INT_FORMAT,
      align: 'right',
      textColor: COLOR.rose,
    },
  ]);

  return rows;
}

/**
 * Builds both worksheets of the Excel report. Exposed separately from
 * `createExcelBlob` so unit tests can inspect the generated cell structure.
 */
export function buildExcelSheets(report: ReportData): ExcelSheet[] {
  const count = report.transactions.length;
  return [
    {
      sheet: 'Ringkasan',
      data: buildSummarySheet(report),
      columns: [{ width: 34 }, { width: 20 }, { width: 12 }, { width: 12 }],
      showGridLines: false,
    },
    {
      sheet: 'Transaksi',
      data: buildTransactionsSheet(report),
      columns: [
        { width: 14 },
        { width: 9 },
        { width: 14 },
        { width: 26 },
        { width: 50 },
        { width: 17 },
        { width: 17 },
      ],
      stickyRowsCount: 1,
      ...(count > 0
        ? { autoFilter: { from: { row: 1, column: 1 }, to: { row: count + 1, column: 7 } } }
        : {}),
    },
  ];
}

/** Generates the `.xlsx` workbook as a Blob (works offline, no server needed). */
export async function createExcelBlob(report: ReportData): Promise<Blob> {
  return writeXlsxFile(buildExcelSheets(report), {
    fontFamily: 'Calibri',
    fontSize: 11,
    worker: false,
  }).toBlob();
}
