import { useMemo, useState } from 'react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  PieChart, Pie, Cell, ResponsiveContainer, Legend,
  BarChart, Bar
} from 'recharts';
import { TrendingUp, TrendingDown, CreditCard, Receipt, ChevronLeft, ChevronRight, AlertCircle } from 'lucide-react';
import type { AppData } from '../store';
import { calculateTax } from '../store';

interface Props { data: AppData }

const COLORS = ['#6366f1', '#22d3ee', '#f59e0b', '#10b981', '#f43f5e', '#a78bfa', '#fb923c', '#34d399'];

function fmt(n: number) {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(n);
}

type View = 'household' | 'person1' | 'person2';

export default function Overview({ data }: Props) {
  const { settings } = data;

  // ── Year cycling ─────────────────────────────────────────────────
  const txYears = useMemo(() => {
    const s = new Set(data.transactions.map(t => new Date(t.date).getFullYear()));
    s.add(new Date().getFullYear());
    return Array.from(s).sort((a, b) => b - a); // desc
  }, [data.transactions]);

  const [selectedYear, setSelectedYear] = useState(() => new Date().getFullYear());
  const [view, setView] = useState<View>('household');

  const yearIdx = txYears.indexOf(selectedYear);
  const canPrev = yearIdx < txYears.length - 1;
  const canNext = yearIdx > 0;

  const yearTxs = useMemo(
    () => data.transactions.filter(t => new Date(t.date).getFullYear() === selectedYear),
    [data.transactions, selectedYear]
  );

  const hasData = yearTxs.length > 0;

  // ── Household calcs ───────────────────────────────────────────────
  const totalIncome   = yearTxs.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const totalExpenses = yearTxs.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const totalDebt     = data.debts.reduce((s, d) => s + d.totalBalance, 0);
  const monthlyDebt   = data.debts.reduce((s, d) => s + d.monthlyPayment, 0);
  const monthlyBills  = data.bills.filter(b => b.frequency === 'monthly').reduce((s, b) => s + b.amount, 0);
  const unpaidBills   = data.bills.filter(b => !b.isPaid).length;

  // ── Per-person calcs ──────────────────────────────────────────────
  function personIncome(key: 'person1' | 'person2') {
    return yearTxs.filter(t => t.type === 'income' && t.person === key).reduce((s, t) => s + t.amount, 0);
  }
  const p1Income = personIncome('person1');
  const p2Income = personIncome('person2');
  const p1Tax = calculateTax(p1Income, data.taxConfig);
  const p2Tax = calculateTax(p2Income, data.taxConfigHeather);

  // ── Monthly trend (6 months) ──────────────────────────────────────
  const monthlyTrend = useMemo(() => {
    return Array.from({ length: 12 }, (_, mo) => {
      const label = new Date(selectedYear, mo, 1).toLocaleString('en-GB', { month: 'short' });
      const txs = yearTxs.filter(t => new Date(t.date).getMonth() === mo);
      return {
        month: label,
        income: txs.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0),
        expenses: txs.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0),
      };
    });
  }, [yearTxs, selectedYear]);

  // ── Expense by category ───────────────────────────────────────────
  const expenseByCategory = useMemo(() => {
    const map: Record<string, number> = {};
    yearTxs.filter(t => t.type === 'expense').forEach(t => {
      map[t.category] = (map[t.category] || 0) + t.amount;
    });
    return Object.entries(map).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }, [yearTxs]);

  // ── Person monthly bar ────────────────────────────────────────────
  function personMonthlyIncome(key: 'person1' | 'person2') {
    return Array.from({ length: 12 }, (_, mo) => ({
      month: new Date(selectedYear, mo, 1).toLocaleString('en-GB', { month: 'short' }),
      income: yearTxs.filter(t => t.type === 'income' && t.person === key && new Date(t.date).getMonth() === mo)
        .reduce((s, t) => s + t.amount, 0),
    }));
  }

  // ── Shared header ─────────────────────────────────────────────────
  const personKey = view === 'person1' ? 'person1' : 'person2';
  const personName = view === 'person1' ? settings.person1Name : settings.person2Name;
  const personTax  = view === 'person1' ? p1Tax : p2Tax;

  return (
    <div className="space-y-5">

      {/* Year selector + view toggle */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        {/* Year nav */}
        <div className="flex items-center gap-2 bg-slate-800 border border-slate-700 rounded-xl px-2 py-1">
          <button disabled={!canPrev} onClick={() => setSelectedYear(txYears[yearIdx + 1])}
            className="p-1 rounded-lg text-slate-400 hover:text-white disabled:opacity-30 transition-colors">
            <ChevronLeft size={16} />
          </button>
          <span className="text-white font-semibold text-sm px-2 min-w-[3rem] text-center">{selectedYear}</span>
          <button disabled={!canNext} onClick={() => setSelectedYear(txYears[yearIdx - 1])}
            className="p-1 rounded-lg text-slate-400 hover:text-white disabled:opacity-30 transition-colors">
            <ChevronRight size={16} />
          </button>
        </div>

        {/* View toggle */}
        <div className="flex rounded-xl bg-slate-800 border border-slate-700 p-1 gap-1">
          {([
            { id: 'household', label: 'Household' },
            { id: 'person1',   label: settings.person1Name },
            { id: 'person2',   label: settings.person2Name },
          ] as { id: View; label: string }[]).map(v => (
            <button key={v.id} onClick={() => setView(v.id)}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${view === v.id ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}>
              {v.label}
            </button>
          ))}
        </div>
      </div>

      {/* Unpaid bills alert */}
      {unpaidBills > 0 && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-amber-300 text-sm">
          <AlertCircle size={16} />
          {unpaidBills} unpaid bill{unpaidBills !== 1 ? 's' : ''} this month
        </div>
      )}

      {/* No data state */}
      {!hasData ? (
        <div className="rounded-2xl border border-slate-700/50 bg-slate-800/40 py-24 text-center">
          <div className="text-4xl mb-3">🤷</div>
          <div className="text-xl font-semibold text-white mb-1">Whoops, no data found</div>
          <div className="text-slate-400 text-sm">No transactions recorded for {selectedYear}. Try importing a file or add transactions manually.</div>
        </div>
      ) : view === 'household' ? (
        <HouseholdView
          totalIncome={totalIncome}
          totalExpenses={totalExpenses}
          totalDebt={totalDebt}
          monthlyDebt={monthlyDebt}
          monthlyBills={monthlyBills}
          p1Income={p1Income}
          p2Income={p2Income}
          p1Name={settings.person1Name}
          p2Name={settings.person2Name}
          monthlyTrend={monthlyTrend}
          expenseByCategory={expenseByCategory}
          selectedYear={selectedYear}
        />
      ) : (
        <PersonView
          personName={personName}
          personKey={personKey}
          tax={personTax}
          monthlyIncome={personMonthlyIncome(personKey)}
          selectedYear={selectedYear}
        />
      )}
    </div>
  );
}

// ── Household view ────────────────────────────────────────────────────────────

function HouseholdView({ totalIncome, totalExpenses, totalDebt, monthlyDebt, monthlyBills,
  p1Income, p2Income, p1Name, p2Name, monthlyTrend, expenseByCategory, selectedYear }: {
  totalIncome: number; totalExpenses: number; totalDebt: number; monthlyDebt: number;
  monthlyBills: number; p1Income: number; p2Income: number; p1Name: string; p2Name: string;
  monthlyTrend: { month: string; income: number; expenses: number }[];
  expenseByCategory: { name: string; value: number }[];
  selectedYear: number;
}) {
  const net = totalIncome - totalExpenses;
  return (
    <div className="space-y-5">
      {/* Cards */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label={`${selectedYear} Income`}  value={fmt(totalIncome)}   sub={`${p1Name}: ${fmt(p1Income)} · ${p2Name}: ${fmt(p2Income)}`} icon={<TrendingUp size={18}/>}  color="text-emerald-400" bg="bg-emerald-400/10" />
        <StatCard label={`${selectedYear} Expenses`} value={fmt(totalExpenses)} sub={`Net: ${fmt(net)}`}                                          icon={<TrendingDown size={18}/>} color="text-rose-400"    bg="bg-rose-400/10" />
        <StatCard label="Outstanding Debt"           value={fmt(totalDebt)}     sub={`${fmt(monthlyDebt)}/mo payments`}                           icon={<CreditCard size={18}/>}   color="text-violet-400"  bg="bg-violet-400/10" />
        <StatCard label="Monthly Bills"              value={fmt(monthlyBills)}  sub={`${fmt(monthlyBills * 12)}/year`}                            icon={<Receipt size={18}/>}      color="text-amber-400"   bg="bg-amber-400/10" />
      </div>

      {/* Charts */}
      <div className="grid gap-5 md:grid-cols-2">
        <div className="rounded-2xl bg-slate-800/60 p-5 border border-slate-700/50">
          <h3 className="mb-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">Household Income vs Expenses — {selectedYear}</h3>
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={monthlyTrend}>
              <defs>
                <linearGradient id="ig" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/><stop offset="95%" stopColor="#10b981" stopOpacity={0}/></linearGradient>
                <linearGradient id="eg" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#f43f5e" stopOpacity={0.3}/><stop offset="95%" stopColor="#f43f5e" stopOpacity={0}/></linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="month" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => `£${(v/1000).toFixed(0)}k`} />
              <Tooltip contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 8 }} formatter={(v) => fmt(Number(v))} />
              <Area type="monotone" dataKey="income" stroke="#10b981" fill="url(#ig)" strokeWidth={2} name="Income" />
              <Area type="monotone" dataKey="expenses" stroke="#f43f5e" fill="url(#eg)" strokeWidth={2} name="Expenses" />
              <Legend wrapperStyle={{ fontSize: 11, color: '#94a3b8' }} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="rounded-2xl bg-slate-800/60 p-5 border border-slate-700/50">
          <h3 className="mb-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">Expense Breakdown — {selectedYear}</h3>
          {expenseByCategory.length === 0 ? (
            <div className="flex h-[200px] items-center justify-center text-slate-500 text-sm">No expenses recorded</div>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie data={expenseByCategory} cx="50%" cy="50%" innerRadius={50} outerRadius={80} paddingAngle={3} dataKey="value">
                  {expenseByCategory.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 8 }} formatter={(v) => fmt(Number(v))} />
                <Legend wrapperStyle={{ fontSize: 11, color: '#94a3b8' }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Household summary */}
      <div className="rounded-2xl bg-slate-800/60 p-5 border border-slate-700/50">
        <h3 className="mb-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Household Summary — {selectedYear}</h3>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <SummaryItem label="Gross Household Income" value={fmt(totalIncome)} />
          <SummaryItem label="Total Expenses"          value={fmt(totalExpenses)} />
          <SummaryItem label="Mortgage / Debt Payments" value={fmt(monthlyDebt * 12)} sub="per year" />
          <SummaryItem label="Bills (annual)"           value={fmt(monthlyBills * 12)} />
          <SummaryItem label="Net Position"             value={fmt(net)} highlight={net >= 0} warn={net < 0} />
          <SummaryItem label="After Debt Payments"      value={fmt(net - monthlyDebt * 12)} highlight={(net - monthlyDebt * 12) >= 0} warn={(net - monthlyDebt * 12) < 0} />
          <SummaryItem label="Outstanding Debt Total"   value={fmt(totalDebt)} />
          <SummaryItem label="Monthly Commitments"      value={fmt(monthlyDebt + monthlyBills)} sub="/month" />
        </div>
      </div>
    </div>
  );
}

// ── Personal view ─────────────────────────────────────────────────────────────

function PersonView({ personName, tax, monthlyIncome, selectedYear }: {
  personName: string;
  personKey: 'person1' | 'person2';
  tax: ReturnType<typeof calculateTax>;
  monthlyIncome: { month: string; income: number }[];
  selectedYear: number;
}) {
  return (
    <div className="space-y-5">
      {/* Cards */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label="Gross Income"       value={fmt(tax.grossIncome)}    sub={`${selectedYear}`}                             icon={<TrendingUp size={18}/>}  color="text-white"       bg="bg-slate-500/20" />
        <StatCard label="Income Tax (PAYE)"  value={fmt(tax.totalIncomeTax)} sub={`${tax.effectiveRate.toFixed(1)}% effective`}  icon={<TrendingDown size={18}/>} color="text-rose-400"    bg="bg-rose-400/10" />
        <StatCard label="National Insurance" value={fmt(tax.totalNI)}        sub={`Total deductions: ${fmt(tax.totalDeductions)}`} icon={<TrendingDown size={18}/>} color="text-amber-400"   bg="bg-amber-400/10" />
        <StatCard label="Net Income"         value={fmt(tax.netIncome)}      sub="after tax & NI"                                icon={<TrendingUp size={18}/>}  color="text-emerald-400" bg="bg-emerald-400/10" />
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {/* Monthly bar chart */}
        <div className="rounded-2xl bg-slate-800/60 p-5 border border-slate-700/50">
          <h3 className="mb-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{personName} Monthly Income — {selectedYear}</h3>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={monthlyIncome} barSize={14}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="month" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => `£${(v/1000).toFixed(0)}k`} />
              <Tooltip contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 8 }} formatter={(v) => fmt(Number(v))} />
              <Bar dataKey="income" name="Income" fill="#6366f1" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Tax breakdown */}
        <div className="rounded-2xl bg-slate-800/60 p-5 border border-slate-700/50 space-y-2.5">
          <h3 className="mb-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">{personName} Tax Breakdown — {selectedYear}</h3>
          {[
            { label: 'Gross Income',         value: tax.grossIncome },
            { label: 'Personal Allowance',   value: -Math.min(tax.grossIncome, 12570) },
            { label: 'Taxable Income',        value: tax.taxableIncome },
            null,
            { label: 'Basic Rate Tax',        value: tax.basicTax },
            { label: 'Higher Rate Tax',       value: tax.higherTax },
            { label: 'Additional Rate Tax',   value: tax.additionalTax },
            { label: 'National Insurance',    value: tax.totalNI },
            null,
            { label: 'Total Deductions',      value: tax.totalDeductions },
            { label: 'Net Income',            value: tax.netIncome },
          ].map((row, i) =>
            row === null
              ? <div key={i} className="border-t border-slate-700/50" />
              : (
                <div key={i} className="flex justify-between text-sm text-slate-400">
                  <span>{row.label}</span>
                  <span className={`font-mono ${row.value < 0 ? 'text-emerald-400' : 'text-white'}`}>
                    {row.value < 0 ? `-${fmt(-row.value)}` : fmt(row.value)}
                  </span>
                </div>
              )
          )}
          <div className="border-t border-slate-700/50 pt-2 flex justify-between text-sm">
            <span className="text-slate-400">Effective Rate</span>
            <span className="font-mono font-semibold text-amber-400">{tax.effectiveRate.toFixed(2)}%</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Shared sub-components ─────────────────────────────────────────────────────

function StatCard({ label, value, sub, icon, color, bg }: {
  label: string; value: string; sub?: string; icon: React.ReactNode; color: string; bg: string;
}) {
  return (
    <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 p-4">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-slate-400 uppercase tracking-wide leading-tight">{label}</span>
        <span className={`${color} ${bg} rounded-lg p-1.5 shrink-0`}>{icon}</span>
      </div>
      <div className="text-xl font-bold text-white">{value}</div>
      {sub && <div className="text-xs text-slate-400 mt-1 leading-tight">{sub}</div>}
    </div>
  );
}

function SummaryItem({ label, value, sub, highlight, warn }: {
  label: string; value: string; sub?: string; highlight?: boolean; warn?: boolean;
}) {
  return (
    <div className={`rounded-xl p-3 ${highlight ? 'bg-emerald-500/10 border border-emerald-500/30' : warn ? 'bg-rose-500/10 border border-rose-500/30' : 'bg-slate-700/40'}`}>
      <div className="text-xs text-slate-400 mb-1">{label}</div>
      <div className={`font-semibold ${highlight ? 'text-emerald-300' : warn ? 'text-rose-300' : 'text-white'}`}>{value}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </div>
  );
}
