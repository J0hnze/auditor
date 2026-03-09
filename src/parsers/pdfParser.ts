import type { RawTransaction } from '../components/BankSmartAnalysis';

// Set up pdfjs worker via Vite's URL resolution
// We do this lazily so it doesn't block the main bundle
async function getPdfJs() {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
  ).href;
  return pdfjs;
}

// ── Date parsing ──────────────────────────────────────────────────────────────

const MONTH_MAP: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};

function parseDate(raw: string): string | null {
  // DD/MM/YYYY or DD-MM-YYYY
  const ukNum = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (ukNum) {
    const [, d, m, y] = ukNum;
    const dt = new Date(`${y}-${m.padStart(2,'0')}-${d.padStart(2,'0')}`);
    if (!isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
  }
  // DD/MM/YY
  const ukShort = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2})$/);
  if (ukShort) {
    const [, d, m, y] = ukShort;
    const dt = new Date(`20${y}-${m.padStart(2,'0')}-${d.padStart(2,'0')}`);
    if (!isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
  }
  // DD MMM YYYY or DD MMM YY
  const ukMonth = raw.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{2,4})$/);
  if (ukMonth) {
    const [, d, mon, y] = ukMonth;
    const m = MONTH_MAP[mon.toLowerCase()];
    if (m) {
      const year = y.length === 2 ? `20${y}` : y;
      const dt = new Date(`${year}-${m}-${d.padStart(2,'0')}`);
      if (!isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
    }
  }
  // YYYY-MM-DD
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  return null;
}

function parseAmount(raw: string): number | null {
  // Remove currency symbols, commas, spaces
  const cleaned = raw.replace(/[£$€,\s]/g, '').replace(/\((.+)\)/, '-$1');
  const n = parseFloat(cleaned);
  return isNaN(n) ? null : n;
}

// ── Text extraction ───────────────────────────────────────────────────────────

interface TextItem {
  text: string;
  x: number;
  y: number;
}

async function extractTextItems(buffer: ArrayBuffer): Promise<TextItem[][]> {
  const pdfjs = await getPdfJs();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
  const allPages: TextItem[][] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const items: TextItem[] = [];

    for (const item of content.items) {
      if ('str' in item && item.str.trim()) {
        const tx = item.transform;
        items.push({ text: item.str.trim(), x: Math.round(tx[4]), y: Math.round(tx[5]) });
      }
    }
    allPages.push(items);
  }

  return allPages;
}

// Group items into rows by Y coordinate (within 3px tolerance)
function groupIntoRows(items: TextItem[]): string[][] {
  const rows = new Map<number, TextItem[]>();
  for (const item of items) {
    // Find a nearby Y bucket
    let bucketY = item.y;
    for (const y of rows.keys()) {
      if (Math.abs(y - item.y) <= 3) { bucketY = y; break; }
    }
    if (!rows.has(bucketY)) rows.set(bucketY, []);
    rows.get(bucketY)!.push(item);
  }
  // Sort rows top-to-bottom (PDF Y increases upward, so sort descending)
  return Array.from(rows.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([, items]) => items.sort((a, b) => a.x - b.x).map(i => i.text));
}

// ── Main parse strategies ─────────────────────────────────────────────────────

// Strategy 1: Row-based — each row starts with a date
function strategyRowBased(rows: string[][]): RawTransaction[] {
  const transactions: RawTransaction[] = [];
  const amountRe = /^-?£?[\d,]+\.\d{2}$/;

  for (const row of rows) {
    if (row.length < 2) continue;

    const date = parseDate(row[0]);
    if (!date) continue;

    // Find amount — look from right for a number matching amount pattern
    let amount: number | null = null;
    let amountIdx = -1;
    for (let i = row.length - 1; i >= 1; i--) {
      if (amountRe.test(row[i].replace(/\s/g, ''))) {
        amount = parseAmount(row[i]);
        amountIdx = i;
        break;
      }
    }
    if (amount === null) continue;

    // Description is everything between date and amount
    const descParts = row.slice(1, amountIdx === -1 ? undefined : amountIdx).filter(s => !parseDate(s));
    const description = descParts.join(' ').trim();
    if (!description) continue;

    // Check for DR/CR suffix in surrounding cells
    const afterAmount = amountIdx < row.length - 1 ? row[amountIdx + 1].toUpperCase() : '';
    let type: 'income' | 'expense' = amount < 0 ? 'income' : 'expense';
    if (afterAmount === 'CR' || afterAmount === 'CREDIT') type = 'income';
    if (afterAmount === 'DR' || afterAmount === 'DEBIT')  type = 'expense';

    transactions.push({
      date, description, amount: Math.abs(amount), type,
      category: type === 'income' ? 'Other Income' : 'Other',
      tags: [], source: '',
    });
  }
  return transactions;
}

// Strategy 2: Flat text — scan all text joined as one blob
function strategyFlatText(allText: string): RawTransaction[] {
  const transactions: RawTransaction[] = [];

  // Pattern: date followed by description and amount on same or next line
  // Matches: 01/01/2024  TESCO STORES     -23.45
  const lineRe = /(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{1,2}\s+[A-Za-z]{3}\s+\d{4})\s+(.+?)\s+(-?£?[\d,]+\.\d{2})/g;
  let match: RegExpExecArray | null;

  while ((match = lineRe.exec(allText)) !== null) {
    const date = parseDate(match[1]);
    if (!date) continue;
    const description = match[2].trim();
    const amount = parseAmount(match[3]);
    if (!description || amount === null) continue;

    transactions.push({
      date, description, amount: Math.abs(amount),
      type: amount < 0 ? 'expense' : 'income',
      category: amount < 0 ? 'Other' : 'Other Income',
      tags: [], source: '',
    });
  }

  return transactions;
}

// ── PII redaction ─────────────────────────────────────────────────────────────
// Strip recognisable account/sort-code patterns from text before it leaves the parser.
// This sample is only ever shown in the UI for debugging — it is never stored — but
// we scrub it anyway as a defence-in-depth measure.
function redactPii(text: string): string {
  return text
    // UK sort codes: 12-34-56 or 123456
    .replace(/\b\d{2}-\d{2}-\d{2}\b/g, '??-??-??')
    .replace(/\b\d{6}\b(?!\.\d)/g, '??????')          // 6-digit run (not part of a decimal)
    // UK account numbers: exactly 8 digits
    .replace(/\b\d{8}\b/g, '????????')
    // Card / long account numbers: 12-19 digits (with or without spaces)
    .replace(/\b(?:\d[\s-]?){12,19}\d\b/g, '[redacted]')
    // IBAN-style: GB + 2 digits + 4 letters + 14 digits
    .replace(/\bGB\d{2}[A-Z]{4}\d{14}\b/gi, '[redacted]');
}

// ── Public API ────────────────────────────────────────────────────────────────

export interface PdfParseResult {
  transactions: RawTransaction[];
  warnings: string[];
  pageCount: number;
  rawTextSample: string; // first 500 chars for debugging
}

export async function parsePdf(buffer: ArrayBuffer, source: string): Promise<PdfParseResult> {
  const warnings: string[] = [];
  let pageCount = 0;
  let rawTextSample = '';

  try {
    const pages = await extractTextItems(buffer);
    pageCount = pages.length;

    const allRows: string[][] = pages.flatMap(items => groupIntoRows(items));
    rawTextSample = redactPii(allRows.slice(0, 20).map(r => r.join(' ')).join('\n').slice(0, 500));

    // Try row-based first (better accuracy)
    let transactions = strategyRowBased(allRows);

    // Fall back to flat-text regex if row-based found nothing
    if (transactions.length === 0) {
      const flatText = allRows.map(r => r.join(' ')).join('\n');
      transactions = strategyFlatText(flatText);
      if (transactions.length > 0) {
        warnings.push('Used fallback text parsing — some descriptions may be incomplete.');
      }
    }

    if (transactions.length === 0) {
      warnings.push(
        `No transactions detected in the PDF (${pageCount} page${pageCount !== 1 ? 's' : ''}). ` +
        'PDFs vary widely — try exporting as CSV from your bank instead for reliable results.'
      );
    }

    return { transactions: transactions.map(t => ({ ...t, source })), warnings, pageCount, rawTextSample };
  } catch (err) {
    return {
      transactions: [],
      warnings: [`Failed to read PDF: ${err instanceof Error ? err.message : 'Unknown error'}. Try a CSV export instead.`],
      pageCount,
      rawTextSample,
    };
  }
}
