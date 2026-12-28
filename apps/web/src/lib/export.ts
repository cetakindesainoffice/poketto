import type { ReportData } from './report';

export {
  buildReportData,
  DELETED_CATEGORY_LABEL,
  formatPercentID,
  sortTransactionsForReport,
} from './report';
export type {
  ExportBundle,
  ReportCategoryRow,
  ReportData,
  ReportTransaction,
} from './report';

export type ReportFormat = 'xlsx' | 'pdf';

export function reportFilename(format: ReportFormat, dateStamp: string): string {
  return `poketto-laporan-${dateStamp}.${format}`;
}

/** Triggers a browser download for an in-memory Blob. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Generates and downloads the Excel workbook. The XLSX library is loaded on
 * demand so it does not weigh down the initial app bundle.
 */
export async function downloadExcelReport(report: ReportData, filename: string): Promise<void> {
  const { createExcelBlob } = await import('./exportExcel');
  const blob = await createExcelBlob(report);
  downloadBlob(blob, filename);
}

/**
 * Generates and downloads the PDF report. jsPDF and the table plugin are
 * loaded on demand so they do not weigh down the initial app bundle.
 */
export async function downloadPdfReport(report: ReportData, filename: string): Promise<void> {
  const { createPdfBlob } = await import('./exportPdf');
  const blob = createPdfBlob(report);
  downloadBlob(blob, filename);
}
