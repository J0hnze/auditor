import Papa from 'papaparse';
import type { RawTransaction } from '../components/BankSmartAnalysis';

const COLUMN_PATTERNS = {
  date:            [/^date$/i, /^trans.*date/i, /^value.*date/i, /^posted/i, /^transaction.*date/i],
  description:     [/^desc/i, /^narr/i, /^detail/i, /^particulars/i, /^reference/i, /^memo/i, /^payee/i, /^merchant/i, /^name$/i],
  transactionType: [/^transaction\s*type$/i, /^trans\s*type$/i, /^type$/i, /^tx\s*type$/i],
  amount:          [/^amount$/i, /^value$/i, /^transaction.*amount/i],
  debit:           [/^debit$/i, /^money.*out/i, /^out$/i, /^withdrawal/i, /^paid.*out/i, /^paid\s+out/i],
  credit:          [/^credit$/i, /^money.*in/i, /^in$/i, /^deposit/i, /^paid.*in/i, /^paid\s+in/i],
};

// Transaction type values that indicate a recurring bill
const BILL_TYPE_RE     = /direct\s*debit|standing\s*order/i;
const RECURRING_TYPE_RE = /direct\s*debit|standing\s*order|subscription|regular/i;

function matchColumn(headers: string[], patterns: RegExp[]): string | null {
  for (const pattern of patterns) {
    const match = headers.find(h => pattern.test(h.trim()));
    if (match) return match;
  }
  return null;
}

/**
 * Score a row of cells against known column patterns.
 * Higher = more likely to be the header row.
 */
function scoreAsHeader(cells: string[]): number {
  let score = 0;
  for (const cell of cells) {
    const s = cell.trim().replace(/^["'`]|["'`]$/g, '');
    for (const patterns of Object.values(COLUMN_PATTERNS)) {
      if (patterns.some(p => p.test(s))) { score++; break; }
    }
  }
  return score;
}

/**
 * Some banks (Lloyds, Halifax, Nationwide…) prepend account info rows before
 * the actual header row. This function scans the first 20 rows and returns
 * the index of the row that best matches known column name patterns.
 */
function findHeaderRowIndex(text: string): number {
  // Quick no-header parse to get raw cells
  const raw = Papa.parse<string[]>(text, { header: false, skipEmptyLines: false, preview: 20 });
  let bestScore = 0;
  let bestIdx   = 0;

  for (let i = 0; i < raw.data.length; i++) {
    const score = scoreAsHeader(raw.data[i] as string[]);
    if (score > bestScore) {
      bestScore = score;
      bestIdx   = i;
    }
  }
  return bestIdx;
}

function parseFlexibleDate(raw: string): string {
  if (!raw) return new Date().toISOString().slice(0, 10);

  // DD/MM/YYYY or DD-MM-YYYY (UK)
  const ukSlash = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (ukSlash) {
    const [, d, m, y] = ukSlash;
    const date = new Date(`${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`);
    if (!isNaN(date.getTime())) return date.toISOString().slice(0, 10);
  }

  // DD MMM YYYY
  const ukMonth = raw.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/);
  if (ukMonth) {
    const date = new Date(`${ukMonth[2]} ${ukMonth[1].padStart(2, '0')} ${ukMonth[3]}`);
    if (!isNaN(date.getTime())) return date.toISOString().slice(0, 10);
  }

  // YYYY-MM-DD (ISO)
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const d = new Date(raw);
  if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);

  return new Date().toISOString().slice(0, 10);
}

function parseAmount(raw: string | number | undefined): number {
  if (raw === undefined || raw === '') return 0;
  let str = String(raw).trim();
  // Handle (123.45) accounting notation for negatives
  const inParens = str.startsWith('(') && str.endsWith(')');
  if (inParens) str = str.slice(1, -1).trim();
  // Strip currency symbols (all unicode variants), thousands separators, whitespace
  // Then keep only digits, decimal point, and leading minus
  str = str
    .replace(/[£$€¥\u00A3\u20AC\u0024\u00A5\u00A4]/g, '') // currency glyphs
    .replace(/[,\s]/g, '')                                   // commas + spaces
    .replace(/[^\d.\-]/g, '');                               // anything else non-numeric
  const n = parseFloat(str);
  if (isNaN(n)) return 0;
  return inParens && n > 0 ? -n : n;
}

export interface CsvColumnMap {
  date: string;
  description: string;
  transactionType?: string;
  amount?: string;
  debit?: string;
  credit?: string;
  balance?: string;
}

export interface CsvParseResult {
  transactions: RawTransaction[];
  warnings: string[];
  detectedColumns: Record<string, string>;
  headers: string[];
  skippedRows: number;
  /** First 10 raw data rows — used to render a preview table in the mapper UI */
  previewRows: Record<string, string>[];
}

/** Auto-detect column roles from a list of header strings. */
export function detectColumns(headers: string[]): Partial<CsvColumnMap> {
  return {
    date:            matchColumn(headers, COLUMN_PATTERNS.date)            ?? undefined,
    description:     matchColumn(headers, COLUMN_PATTERNS.description)     ?? undefined,
    transactionType: matchColumn(headers, COLUMN_PATTERNS.transactionType) ?? undefined,
    amount:          matchColumn(headers, COLUMN_PATTERNS.amount)          ?? undefined,
    debit:           matchColumn(headers, COLUMN_PATTERNS.debit)           ?? undefined,
    credit:          matchColumn(headers, COLUMN_PATTERNS.credit)          ?? undefined,
    balance:         matchColumn(headers, [/^balance/i, /^running.*balance/i]) ?? undefined,
  };
}

/**
 * Parse CSV text into RawTransactions.
 * Automatically skips bank metadata rows before the real header.
 * `explicit` column mapping overrides auto-detection when provided.
 */
export function parseCsv(
  text: string,
  source: string,
  explicit?: Partial<CsvColumnMap>,
): CsvParseResult {
  const warnings: string[] = [];
  const transactions: RawTransaction[] = [];

  // ── Find real header row (skip bank account info preamble) ───────────────
  const headerRowIdx = findHeaderRowIndex(text);
  let effectiveText = text;
  if (headerRowIdx > 0) {
    const lines = text.split(/\r?\n/);
    effectiveText = lines.slice(headerRowIdx).join('\n');
  }

  const result = Papa.parse<Record<string, string>>(effectiveText, {
    header: true,
    skipEmptyLines: true,
    transformHeader: h => h.trim(),
  });

  if (result.errors.length > 0) {
    warnings.push(`CSV parse warning: ${result.errors[0].message}`);
  }

  if (!result.data.length) {
    return { transactions, warnings: ['No data found in CSV file.'], detectedColumns: {}, headers: [], skippedRows: headerRowIdx, previewRows: [] };
  }

  const headers = Object.keys(result.data[0]);
  const auto = detectColumns(headers);

  const cols: CsvColumnMap = {
    date:            explicit?.date            || auto.date            || '',
    description:     explicit?.description     || auto.description     || '',
    transactionType: explicit?.transactionType !== undefined ? explicit.transactionType : auto.transactionType,
    amount:          explicit?.amount          !== undefined ? explicit.amount          : auto.amount,
    debit:           explicit?.debit           !== undefined ? explicit.debit           : auto.debit,
    credit:          explicit?.credit          !== undefined ? explicit.credit          : auto.credit,
  };

  const detectedColumns: Record<string, string> = {};
  if (cols.date)            detectedColumns.date            = cols.date;
  if (cols.description)     detectedColumns.description     = cols.description;
  if (cols.transactionType) detectedColumns.transactionType = cols.transactionType;
  if (cols.amount)          detectedColumns.amount          = cols.amount;
  if (cols.debit)           detectedColumns.debit           = cols.debit;
  if (cols.credit)          detectedColumns.credit          = cols.credit;

  if (!cols.date)        warnings.push(`Could not detect date column. Headers found: ${headers.join(', ')}`);
  if (!cols.description) warnings.push('Could not detect description/payee column.');
  if (!cols.amount && !cols.debit && !cols.credit) {
    warnings.push('Could not detect amount column. Please assign columns in the mapper below.');
  }

  for (const row of result.data) {
    const rawDate = cols.date ? row[cols.date] ?? '' : '';
    const desc    = cols.description ? row[cols.description]?.trim() : '';
    if (!desc) continue;

    let amount = 0;
    let type: 'income' | 'expense' = 'expense';

    if (cols.amount) {
      amount = parseAmount(row[cols.amount]);
      type   = amount >= 0 ? 'income' : 'expense';
      amount = Math.abs(amount);
    } else if (cols.debit || cols.credit) {
      const debit  = parseAmount(cols.debit  ? row[cols.debit]  : undefined);
      const credit = parseAmount(cols.credit ? row[cols.credit] : undefined);
      if (debit  > 0) { amount = debit;  type = 'expense'; }
      if (credit > 0) { amount = credit; type = 'income';  }
    }

    if (amount === 0) continue;

    // Derive tags from Transaction type column
    const txTypeRaw = cols.transactionType ? (row[cols.transactionType] ?? '').trim() : '';
    const tags: string[] = [];
    if (txTypeRaw) {
      if (BILL_TYPE_RE.test(txTypeRaw))     tags.push('recurring');
      else if (RECURRING_TYPE_RE.test(txTypeRaw)) tags.push('recurring');
    }

    transactions.push({
      date:        parseFlexibleDate(rawDate),
      description: desc,
      amount,
      type,
      category:    type === 'income' ? 'Other Income' : 'Other',
      tags,
      source,
    });
  }

  if (transactions.length === 0 && warnings.length === 0) {
    warnings.push('No transactions found — check that your amount columns have non-zero values.');
  }

  return { transactions, warnings, detectedColumns, headers, skippedRows: headerRowIdx, previewRows: result.data.slice(0, 10) as Record<string, string>[] };
}
