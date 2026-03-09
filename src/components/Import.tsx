import { useState, useCallback } from 'react';
import * as XLSX from 'xlsx';
import {
  Upload, FileSpreadsheet, CheckCircle2, AlertTriangle,
  X, Download, ChevronRight, User, FileText, Info, Building2
} from 'lucide-react';
import type { AppData, Transaction, Person } from '../store';
import { generateId, INCOME_CATEGORIES, EXPENSE_CATEGORIES, PEOPLE, personLabel } from '../store';
import BankSmartAnalysis, { type RawTransaction, type MerchantGroup } from './BankSmartAnalysis';
import TagBadge from './TagBadge';
import { parseCsv, detectColumns, type CsvColumnMap } from '../parsers/csvParser';
import { parseQif } from '../parsers/qifParser';
import { parsePdf } from '../parsers/pdfParser';

// ─── Types ───────────────────────────────────────────────────────────────────

export type DocType = 'payslip' | 'house-budget' | 'tax-summary' | 'bank-statement';
type PersonOption = Person | 'auto';
type BankMode = 'solo-person1' | 'solo-person2' | 'joint';

interface DocTypeOption {
  id: DocType;
  label: string;
  description: string;
  formats: string;
  defaultPerson: PersonOption;
}

const DOC_TYPES: DocTypeOption[] = [
  { id: 'payslip',        label: 'Payslip / Salary',  description: 'Monthly payslip or salary summary spreadsheet', formats: 'Tax Summary.xlsx — Tax Cals sheet',              defaultPerson: 'person1' },
  { id: 'house-budget',   label: 'House Budget',       description: 'Monthly household income and expenses tracker', formats: 'House March 2026.xlsx — Transactions sheet',      defaultPerson: 'auto' },
  { id: 'bank-statement', label: 'Bank Statement',     description: 'Raw bank transactions — with smart recurring detection', formats: 'XLSX · CSV · QIF · PDF',              defaultPerson: 'joint' },
  { id: 'tax-summary',    label: 'Tax Summary',        description: 'Year-end tax summary with P60 / PAYE details', formats: 'Tax Summary.xlsx — Sumary sheet',                defaultPerson: 'person1' },
];

interface ParsedPreview {
  filename: string;
  docType: DocType;
  person: PersonOption;
  transactions: ParsedTransaction[];
  warnings: string[];
}

interface ParsedTransaction extends Omit<Transaction, 'id'> {
  source: string;
  duplicate?: boolean;
}

// ─── Category mapping ─────────────────────────────────────────────────────────

const CATEGORY_MAP: Record<string, string> = {
  'Rent': 'Housing', 'Allowance': 'Personal Care', 'Food': 'Food & Groceries',
  'Utils': 'Utilities', 'Misc Bills': 'Other', 'Insurance': 'Healthcare',
  'Entertainment': 'Entertainment', 'Core Bills': 'Utilities', 'Savings': 'Other',
  'Salary': 'Salary', 'Benefits': 'Benefits', 'Transport': 'Transport',
  'Healthcare': 'Healthcare', 'Housing': 'Housing',
};

function mapCategory(raw: string, type: 'income' | 'expense'): string {
  if (CATEGORY_MAP[raw]) return CATEGORY_MAP[raw];
  const pool = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  return pool.find(c => c.toLowerCase().includes(raw.toLowerCase()) || raw.toLowerCase().includes(c.toLowerCase()))
    ?? (type === 'income' ? 'Other Income' : 'Other');
}

function excelSerialToDate(serial: number): string {
  return new Date((serial - 25569) * 86400 * 1000).toISOString().slice(0, 10);
}

function inferPersonFromDesc(desc: string): Person {
  const d = desc.toLowerCase();
  // Generic fallback — income tagged to joint without name hints
  if (d.includes('joint') || d.includes('shared')) return 'joint';
  return 'joint';
}

// ─── Parsers ──────────────────────────────────────────────────────────────────

function parsePayslip(wb: XLSX.WorkBook, filename: string, person: PersonOption): ParsedPreview {
  const sheet = wb.Sheets['Tax Cals'];
  if (!sheet) return { filename, docType: 'payslip', person, transactions: [], warnings: ['Expected a "Tax Cals" sheet.'] };

  const rows = XLSX.utils.sheet_to_json<(string | number)[]>(sheet, { header: 1, defval: '' });
  const transactions: ParsedTransaction[] = [];
  let currentYear = '';
  const assigned: Person = person === 'auto' ? 'person1' : person as Person;

  for (const row of rows) {
    const c0 = String(row[0] || row[1] || '').toLowerCase();
    if (c0.includes('financial year') || c0.includes('finaccial year')) { currentYear = String(row[0] || row[1] || ''); continue; }
    const dateVal = row[2], grossPay = row[3];
    if (typeof dateVal !== 'number' || dateVal < 40000 || typeof grossPay !== 'number' || grossPay <= 0) continue;
    const employer = typeof row[1] === 'string' ? row[1].trim() : 'Employer';
    const bonus = typeof row[4] === 'number' ? row[4] : 0;
    const note = typeof row[0] === 'string' && row[0].trim() ? ` (${row[0].trim()})` : '';
    transactions.push({ date: excelSerialToDate(dateVal), description: `${employer} Salary${note}`, amount: grossPay, category: 'Salary', type: 'income', person: assigned, tags: [], source: `${filename}${currentYear ? ' — ' + currentYear : ''}` });
    if (bonus > 0) transactions.push({ date: excelSerialToDate(dateVal), description: `${employer} Bonus${note}`, amount: bonus, category: 'Salary', type: 'income', person: assigned, tags: [], source: `${filename} — ${currentYear}` });
  }
  return { filename, docType: 'payslip', person, transactions, warnings: transactions.length === 0 ? ['No salary rows found.'] : [] };
}

function parseHouseBudget(wb: XLSX.WorkBook, filename: string, person: PersonOption): ParsedPreview {
  const sheet = wb.Sheets['Transactions'];
  if (!sheet) return { filename, docType: 'house-budget', person, transactions: [], warnings: ['Expected a "Transactions" sheet.'] };

  const rows = XLSX.utils.sheet_to_json<(string | number)[]>(sheet, { header: 1, defval: '' });
  const transactions: ParsedTransaction[] = [];
  let lastDate = '';

  for (let i = 4; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every(c => c === '')) continue;
    if (typeof row[0] === 'number') lastDate = excelSerialToDate(row[0]);
    if (typeof row[1] === 'number' && typeof row[2] === 'string' && row[2].trim()) {
      const expPerson: Person = person !== 'auto' ? (person as Person) : 'joint';
      transactions.push({ date: lastDate || new Date().toISOString().slice(0, 10), description: row[2].trim(), amount: Math.abs(row[1]), category: mapCategory(typeof row[3] === 'string' ? row[3].trim() : '', 'expense'), type: 'expense', person: expPerson, tags: [], source: filename });
    }
    const incDateStr = typeof row[6] === 'number' ? excelSerialToDate(row[6]) : lastDate || new Date().toISOString().slice(0, 10);
    if (typeof row[7] === 'number' && typeof row[8] === 'string' && row[8].trim()) {
      const desc = row[8].trim();
      const incPerson: Person = person !== 'auto' ? (person as Person) : inferPersonFromDesc(desc);
      transactions.push({ date: incDateStr, description: desc, amount: Math.abs(row[7]), category: mapCategory(typeof row[9] === 'string' ? row[9].trim() : '', 'income'), type: 'income', person: incPerson, tags: [], source: filename });
    }
  }
  return { filename, docType: 'house-budget', person, transactions, warnings: [] };
}

function parseBankStatement(wb: XLSX.WorkBook, filename: string): RawTransaction[] {
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, string | number>>(sheet, { defval: '' });
  const transactions: RawTransaction[] = [];
  if (rows.length === 0) return transactions;

  const headers = Object.keys(rows[0]);
  const dateKey = headers.find(h => /date/i.test(h)) ?? '';
  const descKey = headers.find(h => /desc|narr|detail|ref|particulars|memo/i.test(h)) ?? '';
  const amtKey  = headers.find(h => /amount|value|debit|credit/i.test(h)) ?? '';
  if (!descKey || !amtKey) return transactions;

  for (const row of rows) {
    const desc = String(row[descKey] || '').trim();
    const rawAmt = Number(row[amtKey]);
    if (!desc || isNaN(rawAmt) || rawAmt === 0) continue;

    let dateStr = new Date().toISOString().slice(0, 10);
    const rawDate = row[dateKey];
    if (typeof rawDate === 'number' && rawDate > 40000) dateStr = excelSerialToDate(rawDate);
    else if (typeof rawDate === 'string' && rawDate) {
      const d = new Date(rawDate); if (!isNaN(d.getTime())) dateStr = d.toISOString().slice(0, 10);
    }

    transactions.push({ date: dateStr, description: desc, amount: Math.abs(rawAmt), category: rawAmt > 0 ? 'Other Income' : 'Other', type: rawAmt > 0 ? 'income' : 'expense', tags: [], source: filename });
  }
  return transactions;
}

function parseTaxSummary(wb: XLSX.WorkBook, filename: string, person: PersonOption): ParsedPreview {
  const sheet = wb.Sheets['Sumary'] ?? wb.Sheets['Summary'];
  if (!sheet) return { filename, docType: 'tax-summary', person, transactions: [], warnings: ['Expected a "Sumary" sheet.'] };
  const rows = XLSX.utils.sheet_to_json<(string | number)[]>(sheet, { header: 1, defval: '' });
  const assigned: Person = person === 'auto' ? 'person1' : person as Person;
  const yearLabel = rows.find(r => String(r[0]).toLowerCase().includes('year'))?.[0] ?? '';
  for (const row of rows) {
    if (String(row[0]).toLowerCase() !== 'actual') continue;
    const gross = Number(row[1]);
    if (gross > 0) return { filename, docType: 'tax-summary', person, transactions: [{ date: new Date().toISOString().slice(0, 10), description: `${yearLabel} Gross Salary`.trim(), amount: gross, category: 'Salary', type: 'income', person: assigned, tags: [], source: filename }], warnings: [] };
  }
  return { filename, docType: 'tax-summary', person, transactions: [], warnings: ['Could not find an "Actual" row.'] };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function markDuplicates(txs: ParsedTransaction[], existing: Transaction[]): ParsedTransaction[] {
  return txs.map(t => ({
    ...t,
    // Flag as duplicate if date + description match (amount may differ due to rounding / different exports)
    duplicate: existing.some(
      e => e.date === t.date && e.description.toLowerCase() === t.description.toLowerCase()
    ),
  }));
}

function fmt(n: number) {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(n);
}

/** Preview-only amount parser — returns null if the string has no numeric content */
function parsePreviewAmount(raw: string): number | null {
  const str = raw
    .replace(/[£$€¥\u00A3\u20AC\u0024\u00A5\u00A4]/g, '')
    .replace(/[,\s]/g, '')
    .replace(/[^\d.\-]/g, '');
  const n = parseFloat(str);
  return isNaN(n) || n === 0 ? null : Math.abs(n);
}

const PERSON_COLORS: Record<Person, string> = {
  person1: 'bg-indigo-500/20 text-indigo-300',
  person2: 'bg-pink-500/20 text-pink-300',
  joint:   'bg-slate-500/20 text-slate-300',
};

// ─── Component ────────────────────────────────────────────────────────────────

interface Props {
  data: AppData;
  onChange: (data: AppData) => void;
}

type Step = 'configure' | 'upload' | 'columns' | 'analyse' | 'preview';
type FileFormat = 'xlsx' | 'csv' | 'qif' | 'pdf';

const FILE_FORMAT_INFO: Record<FileFormat, { label: string; hint: string; color: string }> = {
  xlsx: { label: 'XLSX',  hint: 'Excel spreadsheet', color: 'text-emerald-400' },
  csv:  { label: 'CSV',   hint: 'Needs columns: Date, Description, Amount (or Debit/Credit)', color: 'text-cyan-400' },
  qif:  { label: 'QIF',   hint: 'Quicken Interchange Format — exported from most UK banks', color: 'text-violet-400' },
  pdf:  { label: 'PDF',   hint: 'Text-based PDFs only — scanned images cannot be parsed. CSV export is more reliable.', color: 'text-amber-400' },
};

export default function Import({ data, onChange }: Props) {
  const { settings } = data;
  const [docType, setDocType]       = useState<DocType>('payslip');
  const [person, setPerson]         = useState<PersonOption>('person1');
  const [bankMode, setBankMode]     = useState<BankMode>('joint');
  const [bankName, setBankName]     = useState('');
  const [bankDigits, setBankDigits] = useState('');
  const [step, setStep]             = useState<Step>('configure');
  const [rawBank, setRawBank]       = useState<RawTransaction[]>([]);
  const [preview, setPreview]       = useState<ParsedPreview | null>(null);
  const [dragOver, setDragOver]     = useState(false);
  const [done, setDone]             = useState(false);
  const [importing, setImporting]   = useState(false);
  const [warnings, setWarnings]     = useState<string[]>([]);
  const [detectedFmt, setDetectedFmt] = useState<FileFormat | null>(null);
  const [csvColumns, setCsvColumns]   = useState<Record<string, string>>({});
  const [pdfSample, setPdfSample]     = useState<string>('');
  // CSV column mapping
  const [csvHeaders, setCsvHeaders]       = useState<string[]>([]);
  const [csvRawText, setCsvRawText]       = useState<string>('');
  const [csvFilename, setCsvFilename]     = useState<string>('');
  const [colMap, setColMap]               = useState<Partial<CsvColumnMap>>({});
  const [csvPreviewRows, setCsvPreviewRows] = useState<Record<string, string>[]>([]);
  const [csvSkippedRows, setCsvSkippedRows] = useState(0);

  const selectedDoc = DOC_TYPES.find(d => d.id === docType)!;

  function selectDocType(dt: DocType) {
    setDocType(dt);
    setPerson(DOC_TYPES.find(d => d.id === dt)?.defaultPerson ?? 'auto');
    setStep('configure');
    setPreview(null);
    setRawBank([]);
    setDone(false);
  }

  function bankPersonFromMode(mode: BankMode): Person {
    return mode === 'solo-person1' ? 'person1' : mode === 'solo-person2' ? 'person2' : 'joint';
  }

  function buildBankRef(): string | undefined {
    if (!bankName.trim()) return undefined;
    const digits = bankDigits.trim().slice(-3);
    return digits ? `${bankName.trim()} ···${digits}` : bankName.trim();
  }

  const handleFiles = useCallback(async (files: FileList | File[]) => {
    setDone(false);
    setCsvColumns({});
    setPdfSample('');

    const ACCEPTED = /\.(xlsx|xls|csv|qif|pdf)$/i;
    const file = Array.from(files).find(f => ACCEPTED.test(f.name));
    if (!file) { setWarnings(['Unsupported file type. Please use XLSX, CSV, QIF or PDF.']); return; }

    const ext = file.name.split('.').pop()?.toLowerCase() as FileFormat;
    setDetectedFmt(ext);
    setWarnings([]);

    const buf = await file.arrayBuffer();

    if (ext === 'csv' || ext === 'qif' || ext === 'pdf') {
      let txs: RawTransaction[] = [];
      let warns: string[] = [];

      if (ext === 'csv') {
        const text = new TextDecoder().decode(buf);
        // Always show the column mapper for CSV bank statements
        const result = parseCsv(text, file.name);
        setCsvHeaders(result.headers);
        setCsvRawText(text);
        setCsvFilename(file.name);
        setCsvPreviewRows(result.previewRows);
        setCsvSkippedRows(result.skippedRows);
        const detected = detectColumns(result.headers);
        setColMap(detected);
        setCsvColumns(result.detectedColumns);
        setWarnings([]);
        setStep('columns');
        return;
      } else if (ext === 'qif') {
        const text = new TextDecoder().decode(buf);
        const result = parseQif(text, file.name);
        txs = result.transactions;
        warns = result.warnings;
      } else {
        const result = await parsePdf(buf, file.name);
        txs = result.transactions;
        warns = result.warnings;
        setPdfSample(result.rawTextSample);
      }

      setWarnings(warns);
      if (txs.length === 0) return;
      setRawBank(txs);
      setStep('analyse');
      return;
    }

    const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });

    if (docType === 'bank-statement') {
      const txs = parseBankStatement(wb, file.name);
      if (txs.length === 0) { setWarnings(['No transactions found. Check the file has Date, Description and Amount columns.']); return; }
      setRawBank(txs);
      setStep('analyse');
    } else {
      let result: ParsedPreview;
      switch (docType) {
        case 'payslip':      result = parsePayslip(wb, file.name, person); break;
        case 'house-budget': result = parseHouseBudget(wb, file.name, person); break;
        default:             result = parseTaxSummary(wb, file.name, person); break;
      }
      result.transactions = markDuplicates(result.transactions, data.transactions);
      setPreview(result);
      setWarnings(result.warnings);
      setStep('preview');
    }
  }, [docType, person, data.transactions]);

  function onFileInput(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files) handleFiles(e.target.files);
    e.target.value = '';
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault(); setDragOver(false); handleFiles(e.dataTransfer.files);
  }

  function applyColumnMap() {
    const result = parseCsv(csvRawText, csvFilename, colMap);
    setCsvColumns(result.detectedColumns);
    if (result.transactions.length === 0) {
      setWarnings(result.warnings.length ? result.warnings : ['No transactions found with these column assignments. Try adjusting the mapping.']);
      return;
    }
    setWarnings(result.warnings);
    setRawBank(result.transactions);
    setStep('analyse');
  }

  function onAnalysisConfirm(groups: MerchantGroup[]) {
    const bankPerson = bankPersonFromMode(bankMode);
    const bankRef = buildBankRef();
    const flat: ParsedTransaction[] = groups
      .filter(g => g.included)
      .flatMap(g => g.transactions.map(t => ({
        ...t,
        person: g.person ?? bankPerson,
        tags: g.tags,
        category: g.category,
        source: t.source,
        ...(bankRef ? { bankRef } : {}),
      })));
    const withDupes = markDuplicates(flat, data.transactions);
    setPreview({ filename: '', docType: 'bank-statement', person: bankPerson, transactions: withDupes, warnings: [] });
    setStep('preview');
  }

  function commitImport() {
    if (!preview) return;
    setImporting(true);
    const newTxs: Transaction[] = preview.transactions
      .filter(t => !t.duplicate)
      .map(t => ({ ...t, id: generateId() }));
    onChange({ ...data, transactions: [...data.transactions, ...newTxs] });
    setPreview(null);
    setRawBank([]);
    setImporting(false);
    setDone(true);
    setStep('configure');
  }

  function exportData() {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    Object.assign(document.createElement('a'), { href: url, download: `auditor-backup-${new Date().toISOString().slice(0, 10)}.json` }).click();
    URL.revokeObjectURL(url);
  }

  const totalNew   = preview?.transactions.filter(t => !t.duplicate).length ?? 0;
  const totalDupes = preview?.transactions.filter(t =>  t.duplicate).length ?? 0;

  return (
    <div className="space-y-5">

      {done && (
        <div className="flex items-center gap-2 rounded-xl bg-emerald-900/30 border border-emerald-700/30 px-4 py-3 text-emerald-300 text-sm">
          <CheckCircle2 size={16} /> Import complete — transactions saved to local storage.
        </div>
      )}

      {/* ── Step 1: Configure ─────────────────────────────────────── */}
      <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 p-5 space-y-5">
        <StepHeader n={1} label="Configure Import" />

        {/* Document type grid */}
        <div>
          <label className="block text-xs text-slate-400 mb-2 flex items-center gap-1.5"><FileText size={12} /> Document Type</label>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {DOC_TYPES.map(opt => (
              <button key={opt.id} onClick={() => selectDocType(opt.id)}
                className={`rounded-xl border p-3 text-left transition-colors ${docType === opt.id ? 'border-indigo-500 bg-indigo-500/15 text-white' : 'border-slate-700 bg-slate-800 text-slate-400 hover:border-slate-500 hover:text-slate-200'}`}>
                <div className="font-medium text-sm mb-0.5">{opt.label}</div>
                <div className="text-xs opacity-70 leading-tight">{opt.description}</div>
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500 mt-2">Expected: <span className="text-slate-400">{selectedDoc.formats}</span></p>
        </div>

        {/* Bank statement options */}
        {docType === 'bank-statement' ? (
          <div className="space-y-4">
            <div>
              <label className="block text-xs text-slate-400 mb-2 flex items-center gap-1.5"><User size={12} /> Statement Type</label>
              <div className="flex gap-2 flex-wrap">
                {([
                  { id: 'solo-person1' as BankMode, label: `Solo — ${settings.person1Name}`, cls: 'bg-indigo-600' },
                  { id: 'solo-person2' as BankMode, label: `Solo — ${settings.person2Name}`, cls: 'bg-pink-600' },
                  { id: 'joint'        as BankMode, label: 'Joint Account',                  cls: 'bg-slate-500' },
                ]).map(opt => (
                  <button key={opt.id} onClick={() => setBankMode(opt.id)}
                    className={`rounded-xl px-4 py-2 text-sm font-medium transition-colors ${bankMode === opt.id ? `${opt.cls} text-white` : 'bg-slate-700 text-slate-300 hover:bg-slate-600'}`}>
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-500 mt-2">
                {bankMode === 'joint'
                  ? 'Transactions tagged as Joint — reassign per-merchant in the smart analysis step.'
                  : `All transactions tagged to ${bankMode === 'solo-person1' ? settings.person1Name : settings.person2Name}.`}
              </p>
            </div>

            {/* Bank name + last 3 digits */}
            <div>
              <label className="block text-xs text-slate-400 mb-2 flex items-center gap-1.5"><Building2 size={12} /> Bank Reference (optional)</label>
              <div className="flex gap-3">
                <input
                  type="text"
                  value={bankName}
                  onChange={e => setBankName(e.target.value)}
                  placeholder="Bank name (e.g. Barclays)"
                  className="flex-1 rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white placeholder-slate-500"
                />
                <input
                  type="text"
                  value={bankDigits}
                  onChange={e => setBankDigits(e.target.value.replace(/\D/g, '').slice(0, 3))}
                  placeholder="Last 3 digits"
                  maxLength={3}
                  className="w-32 rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white placeholder-slate-500 font-mono"
                />
              </div>
              {bankName.trim() && (
                <p className="text-xs text-slate-500 mt-1.5">
                  Will store as: <span className="text-slate-300 font-mono">{buildBankRef()}</span>
                </p>
              )}
            </div>
          </div>
        ) : (
          <div>
            <label className="block text-xs text-slate-400 mb-2 flex items-center gap-1.5"><User size={12} /> Who is this for?</label>
            <div className="flex gap-2 flex-wrap">
              {([...PEOPLE, 'auto'] as PersonOption[]).map(p => (
                <button key={p} onClick={() => setPerson(p)}
                  className={`rounded-xl px-4 py-2 text-sm font-medium transition-colors ${
                    person === p
                      ? p === 'person1' ? 'bg-indigo-600 text-white'
                      : p === 'person2' ? 'bg-pink-600 text-white'
                      : p === 'joint' ? 'bg-slate-500 text-white'
                      : 'bg-slate-600 text-white'
                      : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                  }`}>
                  {p === 'auto' ? 'Auto-detect' : personLabel(p as Person, settings)}
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-500 mt-2">
              {person === 'auto'
                ? 'Auto-detect will tag income to the person based on description. Expenses → Joint.'
                : `All imported transactions will be tagged to ${personLabel(person as Person, settings)}.`}
            </p>
          </div>
        )}
      </div>

      {/* ── Step 2: Upload ────────────────────────────────────────── */}
      <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 p-5 space-y-4">
        <StepHeader n={2} label="Upload File" />
        {step === 'upload' && warnings.map((w, i) => (
          <div key={i} className="flex items-center gap-2 rounded-lg bg-amber-900/20 border border-amber-700/30 px-3 py-2 text-amber-300 text-xs">
            <AlertTriangle size={13} /> {w}
          </div>
        ))}
        <div
          onDragOver={e => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          className={`rounded-xl border-2 border-dashed p-8 text-center transition-colors ${dragOver ? 'border-indigo-500 bg-indigo-500/10' : 'border-slate-700 hover:border-slate-500'}`}
        >
          <FileSpreadsheet size={30} className="mx-auto mb-2 text-slate-500" />
          <p className="text-slate-300 text-sm font-medium mb-1">
            Drop a <span className="text-indigo-300">{selectedDoc.label}</span> file here
          </p>

          <div className="flex justify-center gap-2 mb-3 flex-wrap">
            {(docType === 'bank-statement'
              ? (['xlsx', 'csv', 'qif', 'pdf'] as FileFormat[])
              : (['xlsx'] as FileFormat[])
            ).map(f => (
              <span key={f} className={`rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-xs font-mono font-semibold ${FILE_FORMAT_INFO[f].color}`}>
                .{f}
              </span>
            ))}
          </div>

          <label className="cursor-pointer rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-sm font-medium text-white transition-colors">
            Browse Files
            <input type="file" accept=".xlsx,.xls,.csv,.qif,.pdf" className="hidden" onChange={onFileInput} />
          </label>

          {detectedFmt && FILE_FORMAT_INFO[detectedFmt] && (
            <p className="mt-3 text-xs text-slate-500 flex items-center justify-center gap-1">
              <Info size={11} /> {FILE_FORMAT_INFO[detectedFmt].hint}
            </p>
          )}

          {Object.keys(csvColumns).length > 0 && (
            <div className="mt-3 rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-xs text-left max-w-xs mx-auto">
              <p className="text-slate-400 mb-1 font-medium">Detected columns:</p>
              {Object.entries(csvColumns).map(([role, col]) => (
                <div key={role} className="flex justify-between gap-4">
                  <span className="text-slate-500 capitalize">{role}</span>
                  <span className="text-slate-200 font-mono">"{col}"</span>
                </div>
              ))}
            </div>
          )}

          {pdfSample && (
            <details className="mt-3 text-left max-w-sm mx-auto">
              <summary className="text-xs text-slate-500 cursor-pointer hover:text-slate-300">Show extracted PDF text sample</summary>
              <pre className="mt-1 rounded-lg bg-slate-900 border border-slate-700 p-2 text-xs text-slate-400 overflow-auto max-h-28 whitespace-pre-wrap">{pdfSample}</pre>
            </details>
          )}
        </div>
      </div>

      {/* ── Step 3: CSV Column Mapper ─────────────────────────────── */}
      {step === 'columns' && csvHeaders.length > 0 && (
        <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 p-5 space-y-5">
          <StepHeader n={3} label="Map Columns" />
          <p className="text-xs text-slate-400">
            We found <strong className="text-white">{csvHeaders.length}</strong> columns in your CSV.
            Assign which column contains each piece of data — leave fields set to <span className="text-slate-300 font-mono">— skip —</span> to ignore them.
          </p>

          {/* Header preview */}
          <div className="rounded-xl bg-slate-900/60 border border-slate-700 px-4 py-3">
            <p className="text-xs text-slate-500 mb-2">Columns found in your file:</p>
            <div className="flex flex-wrap gap-1.5">
              {csvHeaders.map(h => (
                <span key={h} className="rounded-full bg-slate-700 border border-slate-600 px-2.5 py-0.5 text-xs text-slate-300 font-mono">{h}</span>
              ))}
            </div>
          </div>

          {csvSkippedRows > 0 && (
            <div className="flex items-center gap-2 rounded-lg bg-indigo-900/20 border border-indigo-700/30 px-3 py-2 text-indigo-300 text-xs">
              <Info size={13} /> Skipped {csvSkippedRows} metadata row{csvSkippedRows !== 1 ? 's' : ''} at the top of the file (account info / sort code etc.)
            </div>
          )}

          {warnings.length > 0 && warnings.map((w, i) => (
            <div key={i} className="flex items-center gap-2 rounded-lg bg-amber-900/20 border border-amber-700/30 px-3 py-2 text-amber-300 text-xs">
              <AlertTriangle size={13} /> {w}
            </div>
          ))}

          {/* Data preview table */}
          {csvPreviewRows.length > 0 && (
            <div>
              <p className="text-xs text-slate-400 font-medium mb-2">
                First {csvPreviewRows.length} rows — mapped columns highlighted.
                Amount columns show the parsed value after stripping £ and commas.
              </p>
              <div className="rounded-xl border border-slate-700 overflow-hidden">
                <div className="overflow-x-auto max-h-56">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-slate-800">
                      <tr className="border-b border-slate-700">
                        {csvHeaders.map(h => {
                          const role = Object.entries(colMap).find(([, v]) => v === h)?.[0];
                          return (
                            <th key={h} className={`px-3 py-2 text-left font-medium whitespace-nowrap ${role ? 'text-indigo-300' : 'text-slate-500'}`}>
                              {h}
                              {role && <span className="ml-1 text-slate-500 font-normal">({role})</span>}
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {csvPreviewRows.map((row, i) => (
                        <tr key={i} className="border-b border-slate-700/40 hover:bg-slate-700/20">
                          {csvHeaders.map(h => {
                            const role = Object.entries(colMap).find(([, v]) => v === h)?.[0];
                            const raw  = row[h] ?? '';
                            const isAmountCol = role === 'debit' || role === 'credit' || role === 'amount' || role === 'balance';
                            let display = raw;
                            let parsed: number | null = null;
                            if (isAmountCol && raw) {
                              const n = parsePreviewAmount(raw);
                              if (n !== null) { parsed = n; display = raw; }
                            }
                            return (
                              <td key={h} className={`px-3 py-1.5 whitespace-nowrap ${role ? 'text-slate-200' : 'text-slate-600'}`}>
                                {isAmountCol && parsed !== null ? (
                                  <span className="flex items-center gap-1.5">
                                    <span className="text-slate-500 line-through">{raw}</span>
                                    <span className="text-emerald-400 font-mono">→ {parsed.toFixed(2)}</span>
                                  </span>
                                ) : (
                                  <span className="max-w-[140px] truncate block">{display}</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <p className="text-xs text-slate-600 mt-1">Dimmed columns will be ignored during import.</p>
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <ColMapRow
              label="Date"
              hint="Transaction date"
              required
              headers={csvHeaders}
              value={colMap.date ?? ''}
              onChange={v => setColMap(m => ({ ...m, date: v || undefined }))}
            />
            <ColMapRow
              label="Description"
              hint="Merchant / payee name"
              required
              headers={csvHeaders}
              value={colMap.description ?? ''}
              onChange={v => setColMap(m => ({ ...m, description: v || undefined }))}
            />
            <ColMapRow
              label="Transaction Type"
              hint={<>Optional — used to auto-tag bills. Direct Debits &amp; Standing Orders get the <span className="text-blue-300">recurring</span> tag automatically.</>}
              headers={csvHeaders}
              value={colMap.transactionType ?? ''}
              onChange={v => setColMap(m => ({ ...m, transactionType: v || undefined }))}
            />
            <ColMapRow
              label="Balance (optional)"
              hint="Running account balance — imported for reference only, not used in calculations."
              headers={csvHeaders}
              value={colMap.balance ?? ''}
              onChange={v => setColMap(m => ({ ...m, balance: v || undefined }))}
            />

            {/* Amount mode toggle */}
            <div className="md:col-span-2">
              <p className="text-xs text-slate-400 mb-2 font-medium">Amount columns</p>
              <div className="flex gap-2 mb-3">
                <button
                  onClick={() => setColMap(m => ({ ...m, amount: undefined }))}
                  className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                    !colMap.amount ? 'bg-indigo-600 text-white' : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                  }`}
                >
                  Separate Money In / Money Out columns
                </button>
                <button
                  onClick={() => setColMap(m => ({ ...m, debit: undefined, credit: undefined }))}
                  className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                    colMap.amount ? 'bg-indigo-600 text-white' : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                  }`}
                >
                  Single signed Amount column
                </button>
              </div>

              {colMap.amount !== undefined ? (
                <ColMapRow
                  label="Amount"
                  hint="Positive = money in, negative = money out"
                  required
                  headers={csvHeaders}
                  value={colMap.amount ?? ''}
                  onChange={v => setColMap(m => ({ ...m, amount: v || undefined }))}
                />
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  <ColMapRow
                    label="Money Out (Paid out / Debit)"
                    hint="Expenses — leave blank if not applicable"
                    headers={csvHeaders}
                    value={colMap.debit ?? ''}
                    onChange={v => setColMap(m => ({ ...m, debit: v || undefined }))}
                  />
                  <ColMapRow
                    label="Money In (Paid in / Credit)"
                    hint="Income — leave blank if not applicable"
                    headers={csvHeaders}
                    value={colMap.credit ?? ''}
                    onChange={v => setColMap(m => ({ ...m, credit: v || undefined }))}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="flex gap-2 justify-end pt-1">
            <button
              onClick={() => setStep('upload')}
              className="rounded-xl bg-slate-700 hover:bg-slate-600 px-4 py-2 text-sm text-slate-300 transition-colors"
            >
              ← Re-upload
            </button>
            <button
              onClick={applyColumnMap}
              disabled={!colMap.date || !colMap.description || (!colMap.amount && !colMap.debit && !colMap.credit)}
              className="rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed px-5 py-2.5 text-sm font-medium text-white transition-colors"
            >
              Apply & Analyse →
            </button>
          </div>
        </div>
      )}

      {/* ── Step 3: Smart analysis (bank statements only) ─────────── */}
      {step === 'analyse' && rawBank.length > 0 && (
        <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 p-5 space-y-4">
          <StepHeader n={3} label="Smart Analysis" />
          <p className="text-xs text-slate-400">
            Transactions grouped by merchant with recurring detection. Assign tags and people, then click Continue.
          </p>
          <BankSmartAnalysis
            transactions={rawBank}
            defaultPerson={bankPersonFromMode(bankMode)}
            settings={settings}
            onConfirm={onAnalysisConfirm}
          />
        </div>
      )}

      {/* ── Step 3/4: Preview & Import ────────────────────────────── */}
      {step === 'preview' && preview && (
        <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 p-5 space-y-4">
          <StepHeader n={docType === 'bank-statement' ? (detectedFmt === 'csv' ? 5 : 4) : 3} label="Preview & Confirm" />

          {preview.filename && (
            <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-slate-700/30 border border-slate-700/50">
              <FileSpreadsheet size={16} className="text-emerald-400" />
              <div className="flex-1 min-w-0">
                <div className="text-sm text-white font-medium">{preview.filename}</div>
                <div className="flex items-center gap-2 text-xs text-slate-400 flex-wrap mt-0.5">
                  <span>{DOC_TYPES.find(d => d.id === preview.docType)?.label}</span>
                  <ChevronRight size={10} className="text-slate-600" />
                  <span className="text-emerald-400">{totalNew} new</span>
                  {totalDupes > 0 && <span className="text-amber-400">{totalDupes} duplicates</span>}
                </div>
              </div>
              <button onClick={() => { setPreview(null); setStep('configure'); }} className="text-slate-500 hover:text-slate-300"><X size={15} /></button>
            </div>
          )}

          <div className="rounded-xl border border-slate-700/50 overflow-hidden">
            <div className="max-h-72 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-slate-800/95">
                  <tr className="text-slate-500 uppercase tracking-wider border-b border-slate-700/50">
                    <th className="px-3 py-2 text-left">Date</th>
                    <th className="px-3 py-2 text-left">Description</th>
                    <th className="px-3 py-2 text-left">Tags</th>
                    <th className="px-3 py-2 text-left">Person</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                    <th className="px-3 py-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.transactions.map((t, i) => (
                    <tr key={i} className={`border-b border-slate-700/20 ${t.duplicate ? 'opacity-35' : ''}`}>
                      <td className="px-3 py-1.5 text-slate-400">{new Date(t.date).toLocaleDateString('en-GB')}</td>
                      <td className="px-3 py-1.5 text-white max-w-[160px] truncate">{t.description}</td>
                      <td className="px-3 py-1.5">
                        <div className="flex gap-1 flex-wrap">
                          {(t.tags ?? []).map(tag => <TagBadge key={tag} tag={tag} />)}
                        </div>
                      </td>
                      <td className="px-3 py-1.5">
                        {t.person && (
                          <span className={`rounded-full px-2 py-0.5 font-medium ${PERSON_COLORS[t.person]}`}>
                            {personLabel(t.person, settings)}
                          </span>
                        )}
                      </td>
                      <td className={`px-3 py-1.5 text-right font-mono font-medium ${t.type === 'income' ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {t.type === 'income' ? '+' : '-'}{fmt(t.amount)}
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        {t.duplicate ? <span className="text-amber-500">skip</span> : <span className="text-emerald-500">new</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <p className="text-sm text-slate-400">
              Importing <strong className="text-white">{totalNew}</strong> transactions
              {totalDupes > 0 && <span className="text-amber-400"> · {totalDupes} duplicates skipped</span>}
            </p>
            <div className="flex gap-2">
              {docType === 'bank-statement' && (
                <button onClick={() => setStep('analyse')} className="rounded-xl bg-slate-700 hover:bg-slate-600 px-4 py-2 text-sm text-slate-300 transition-colors">
                  ← Back to Analysis
                </button>
              )}
              <button onClick={commitImport} disabled={importing || totalNew === 0}
                className="flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed px-5 py-2.5 text-sm font-medium text-white transition-colors">
                <Upload size={15} />
                {importing ? 'Importing…' : `Import ${totalNew} Transactions`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Export / Backup ───────────────────────────────────────── */}
      <div className="border-t border-slate-800 pt-5">
        <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider mb-3">Backup & Export</h3>
        <div className="flex items-center justify-between rounded-2xl bg-slate-800/60 border border-slate-700/50 p-4">
          <div>
            <div className="text-sm text-white font-medium">Export all data</div>
            <div className="text-xs text-slate-400 mt-0.5">Full JSON backup of all transactions, bills and debts</div>
          </div>
          <button onClick={exportData} className="flex items-center gap-2 rounded-xl bg-slate-700 hover:bg-slate-600 px-4 py-2 text-sm text-slate-200 transition-colors">
            <Download size={15} /> Export JSON
          </button>
        </div>
      </div>

      <div className="rounded-2xl bg-emerald-950/40 border border-emerald-700/30 p-4 text-xs text-emerald-400/70 leading-relaxed">
        All data is stored in your browser's <strong className="text-emerald-300">localStorage</strong> — nothing is sent to any server.
        The <code className="bg-emerald-900/40 px-1 rounded">imports/</code> and <code className="bg-emerald-900/40 px-1 rounded">exports/</code> folders are excluded from git.
      </div>
    </div>
  );
}

function StepHeader({ n, label }: { n: number; label: string }) {
  return (
    <div className="flex items-center gap-2 text-sm font-semibold text-slate-300 uppercase tracking-wider">
      <span className="flex items-center justify-center w-5 h-5 rounded-full bg-indigo-600 text-white text-xs shrink-0">{n}</span>
      {label}
    </div>
  );
}

function ColMapRow({
  label, hint, required = false, headers, value, onChange,
}: {
  label: string;
  hint: React.ReactNode;
  required?: boolean;
  headers: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <label className="block text-xs text-slate-300 font-medium mb-0.5">
        {label} {required && <span className="text-rose-400">*</span>}
      </label>
      <p className="text-xs text-slate-500 mb-1.5">{hint}</p>
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className={`w-full rounded-lg border px-3 py-2 text-sm text-white bg-slate-700 transition-colors ${
          required && !value
            ? 'border-rose-500/60 bg-rose-950/20'
            : value
            ? 'border-indigo-500/50 bg-indigo-950/20'
            : 'border-slate-600'
        }`}
      >
        <option value="">— skip —</option>
        {headers.map(h => (
          <option key={h} value={h}>{h}</option>
        ))}
      </select>
    </div>
  );
}
