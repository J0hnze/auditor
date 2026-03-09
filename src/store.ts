export type TransactionType = 'income' | 'expense';

// Internal keys — display names come from AppSettings
export type Person = 'person1' | 'person2' | 'joint';
export const PEOPLE: Person[] = ['person1', 'person2', 'joint'];

export interface AppSettings {
  person1Name: string;
  person2Name: string;
  billCategories: string[];
}

export function personLabel(p: Person, settings: AppSettings): string {
  if (p === 'person1') return settings.person1Name;
  if (p === 'person2') return settings.person2Name;
  return 'Joint';
}

export interface Transaction {
  id: string;
  date: string;
  description: string;
  amount: number;
  category: string;
  type: TransactionType;
  person?: Person;
  tags?: string[];
  bankRef?: string; // e.g. "Barclays ···456"
}

// Predefined tags with colours
export const TAGS: { label: string; color: string; bg: string }[] = [
  { label: 'subscription', color: 'text-violet-300', bg: 'bg-violet-500/20' },
  { label: 'recurring',    color: 'text-blue-300',   bg: 'bg-blue-500/20' },
  { label: 'essential',    color: 'text-emerald-300', bg: 'bg-emerald-500/20' },
  { label: 'can reduce',   color: 'text-rose-300',   bg: 'bg-rose-500/20' },
  { label: 'food & drink', color: 'text-amber-300',  bg: 'bg-amber-500/20' },
  { label: 'coffee',       color: 'text-yellow-300', bg: 'bg-yellow-500/20' },
  { label: 'entertainment',color: 'text-purple-300', bg: 'bg-purple-500/20' },
  { label: 'fuel',         color: 'text-orange-300', bg: 'bg-orange-500/20' },
  { label: 'clothing',     color: 'text-pink-300',   bg: 'bg-pink-500/20' },
  { label: 'transport',    color: 'text-cyan-300',   bg: 'bg-cyan-500/20' },
  { label: 'savings',      color: 'text-green-300',  bg: 'bg-green-500/20' },
  { label: 'work expense', color: 'text-slate-300',  bg: 'bg-slate-500/20' },
  { label: 'luxury',       color: 'text-red-300',    bg: 'bg-red-500/20' },
  { label: 'one-off',      color: 'text-teal-300',   bg: 'bg-teal-500/20' },
];

export function tagStyle(label: string) {
  return TAGS.find(t => t.label === label) ?? { color: 'text-slate-300', bg: 'bg-slate-600/40' };
}

export interface Bill {
  id: string;
  name: string;
  amount: number;
  dueDay: number;
  category: string;
  isPaid: boolean;
  paidDate?: string;
  frequency: 'monthly' | 'quarterly' | 'annual';
}

export interface Debt {
  id: string;
  name: string;
  type: 'mortgage' | 'credit_card' | 'car_finance' | 'personal_loan' | 'other';
  totalBalance: number;
  originalBalance: number;
  interestRate: number;
  monthlyPayment: number;
  startDate: string;
  endDate?: string;
}

export interface TaxConfig {
  taxYear: number;
  personalAllowance: number;
  basicRateBand: number;
  basicRate: number;
  higherRate: number;
  additionalRate: number;
  additionalThreshold: number;
  niThreshold: number;
  niRate: number;
  niUpperLimit: number;
  niUpperRate: number;
}

export interface AppData {
  transactions: Transaction[];
  bills: Bill[];
  debts: Debt[];
  taxConfig: TaxConfig;        // Person 1 tax config
  taxConfigHeather: TaxConfig; // Person 2 tax config
  settings: AppSettings;
}

const DEFAULT_TAX_CONFIG: TaxConfig = {
  taxYear: 2025,
  personalAllowance: 12570,
  basicRateBand: 50270,
  basicRate: 20,
  higherRate: 40,
  additionalRate: 45,
  additionalThreshold: 125140,
  niThreshold: 12570,
  niRate: 8,
  niUpperLimit: 50270,
  niUpperRate: 2,
};

export const BILL_CATEGORIES = [
  'Utilities', 'Insurance', 'Subscriptions', 'Council Tax', 'Internet', 'Phone', 'TV Licence', 'Other'
];

const DEFAULT_SETTINGS: AppSettings = {
  person1Name: 'Person 1',
  person2Name: 'Person 2',
  billCategories: BILL_CATEGORIES,
};

const STORAGE_KEY = 'auditor_data';

// Migrate old string person values to typed keys
function migratePerson(p: unknown): Person | undefined {
  if (p === 'John' || p === 'person1') return 'person1';
  if (p === 'Heather' || p === 'person2') return 'person2';
  if (p === 'Joint' || p === 'joint') return 'joint';
  return undefined;
}

export function loadData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        transactions: (parsed.transactions || []).map((t: Transaction) => ({
          ...t,
          person: migratePerson(t.person),
          tags: t.tags ?? [],
        })),
        bills: parsed.bills || [],
        debts: parsed.debts || [],
        taxConfig: parsed.taxConfig || DEFAULT_TAX_CONFIG,
        taxConfigHeather: parsed.taxConfigHeather || DEFAULT_TAX_CONFIG,
        settings: {
          ...DEFAULT_SETTINGS,
          ...(parsed.settings ?? {}),
          billCategories: parsed.settings?.billCategories ?? BILL_CATEGORIES,
        },
      };
    }
  } catch { /* ignore */ }
  return {
    transactions: [],
    bills: [],
    debts: [],
    taxConfig: DEFAULT_TAX_CONFIG,
    taxConfigHeather: DEFAULT_TAX_CONFIG,
    settings: DEFAULT_SETTINGS,
  };
}

export function saveData(data: AppData): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

export function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function calculateTax(grossIncome: number, config: TaxConfig) {
  const taxableIncome = Math.max(0, grossIncome - config.personalAllowance);
  const basicBandSize = config.basicRateBand - config.personalAllowance;
  const basicTaxable = Math.min(taxableIncome, basicBandSize);
  const higherTaxable = taxableIncome > basicBandSize
    ? Math.min(taxableIncome - basicBandSize, config.additionalThreshold - config.basicRateBand) : 0;
  const additionalTaxable = taxableIncome > (config.additionalThreshold - config.personalAllowance)
    ? taxableIncome - (config.additionalThreshold - config.personalAllowance) : 0;
  const basicTax = basicTaxable * (config.basicRate / 100);
  const higherTax = higherTaxable * (config.higherRate / 100);
  const additionalTax = additionalTaxable * (config.additionalRate / 100);
  const totalIncomeTax = basicTax + higherTax + additionalTax;
  const niIncome = Math.max(0, grossIncome - config.niThreshold);
  const niBasic = Math.min(niIncome, config.niUpperLimit - config.niThreshold);
  const niUpper = niIncome > (config.niUpperLimit - config.niThreshold)
    ? niIncome - (config.niUpperLimit - config.niThreshold) : 0;
  const totalNI = niBasic * (config.niRate / 100) + niUpper * (config.niUpperRate / 100);
  return {
    grossIncome, taxableIncome, basicTax, higherTax, additionalTax,
    totalIncomeTax, totalNI,
    totalDeductions: totalIncomeTax + totalNI,
    netIncome: grossIncome - totalIncomeTax - totalNI,
    effectiveRate: grossIncome > 0 ? ((totalIncomeTax + totalNI) / grossIncome) * 100 : 0,
  };
}

export const INCOME_CATEGORIES = [
  'Salary', 'Freelance', 'Rental Income', 'Dividends', 'Benefits', 'Other Income'
];
export const EXPENSE_CATEGORIES = [
  'Housing', 'Food & Groceries', 'Transport', 'Utilities', 'Entertainment',
  'Healthcare', 'Clothing', 'Education', 'Personal Care', 'Other'
];
