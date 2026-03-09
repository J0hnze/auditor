import { useState } from 'react';
import { Plus, Trash2, Home, CreditCard, Car, Wallet, HelpCircle } from 'lucide-react';
import type { AppData, Debt } from '../store';
import { generateId } from '../store';

interface Props {
  data: AppData;
  onChange: (data: AppData) => void;
}

const EMPTY: Omit<Debt, 'id'> = {
  name: '',
  type: 'mortgage',
  totalBalance: 0,
  originalBalance: 0,
  interestRate: 0,
  monthlyPayment: 0,
  startDate: new Date().toISOString().slice(0, 10),
  endDate: '',
};

const TYPE_ICONS: Record<Debt['type'], React.ReactNode> = {
  mortgage: <Home size={18} />,
  credit_card: <CreditCard size={18} />,
  car_finance: <Car size={18} />,
  personal_loan: <Wallet size={18} />,
  other: <HelpCircle size={18} />,
};

const TYPE_LABELS: Record<Debt['type'], string> = {
  mortgage: 'Mortgage',
  credit_card: 'Credit Card',
  car_finance: 'Car Finance',
  personal_loan: 'Personal Loan',
  other: 'Other',
};

const TYPE_COLORS: Record<Debt['type'], string> = {
  mortgage: 'text-violet-400 bg-violet-400/10',
  credit_card: 'text-rose-400 bg-rose-400/10',
  car_finance: 'text-cyan-400 bg-cyan-400/10',
  personal_loan: 'text-amber-400 bg-amber-400/10',
  other: 'text-slate-400 bg-slate-400/10',
};

function fmt(n: number) {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(n);
}

function progressPct(current: number, original: number) {
  if (!original) return 0;
  return Math.min(100, Math.max(0, ((original - current) / original) * 100));
}

export default function Debts({ data, onChange }: Props) {
  const [form, setForm] = useState<Omit<Debt, 'id'>>(EMPTY);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  function add() {
    if (!form.name || !form.totalBalance) return;
    const updated = [...data.debts, {
      ...form,
      id: generateId(),
      totalBalance: Number(form.totalBalance),
      originalBalance: Number(form.originalBalance) || Number(form.totalBalance),
      interestRate: Number(form.interestRate),
      monthlyPayment: Number(form.monthlyPayment),
    }];
    onChange({ ...data, debts: updated });
    setForm(EMPTY);
    setShowForm(false);
  }

  function updateBalance(id: string, newBalance: number) {
    onChange({
      ...data,
      debts: data.debts.map(d => d.id === id ? { ...d, totalBalance: newBalance } : d),
    });
    setEditing(null);
  }

  function remove(id: string) {
    onChange({ ...data, debts: data.debts.filter(d => d.id !== id) });
  }

  const totalDebt = data.debts.reduce((s, d) => s + d.totalBalance, 0);
  const totalOriginal = data.debts.reduce((s, d) => s + d.originalBalance, 0);
  const totalMonthly = data.debts.reduce((s, d) => s + d.monthlyPayment, 0);
  const totalInterest = data.debts.reduce((s, d) => s + d.totalBalance * (d.interestRate / 100 / 12), 0);

  return (
    <div className="space-y-4">
      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {[
          { label: 'Total Outstanding', value: fmt(totalDebt), sub: `of ${fmt(totalOriginal)} original` },
          { label: 'Monthly Payments', value: fmt(totalMonthly), sub: 'combined payments' },
          { label: 'Est. Monthly Interest', value: fmt(totalInterest), sub: 'approx. interest cost' },
          { label: 'Overall Progress', value: `${totalOriginal > 0 ? ((totalOriginal - totalDebt) / totalOriginal * 100).toFixed(0) : 0}%`, sub: 'paid off' },
        ].map(card => (
          <div key={card.label} className="rounded-2xl bg-slate-800/60 border border-slate-700/50 p-4 text-center">
            <div className="text-xl font-bold text-white">{card.value}</div>
            <div className="text-xs text-slate-400 mt-1">{card.label}</div>
            <div className="text-xs text-slate-500 mt-0.5">{card.sub}</div>
          </div>
        ))}
      </div>

      <div className="flex justify-end">
        <button
          onClick={() => setShowForm(v => !v)}
          className="flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-sm font-medium text-white transition-colors"
        >
          <Plus size={16} /> Add Debt
        </button>
      </div>

      {showForm && (
        <div className="rounded-2xl bg-slate-800/70 border border-slate-700/50 p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">New Debt</h3>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Name</label>
              <input
                type="text"
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Halifax Mortgage"
                className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white placeholder-slate-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Type</label>
              <select
                value={form.type}
                onChange={e => setForm(f => ({ ...f, type: e.target.value as Debt['type'] }))}
                className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white"
              >
                {Object.entries(TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Current Balance (£)</label>
              <input
                type="number"
                value={form.totalBalance || ''}
                onChange={e => setForm(f => ({ ...f, totalBalance: parseFloat(e.target.value) || 0 }))}
                placeholder="0.00"
                min="0"
                step="0.01"
                className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white placeholder-slate-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Original Balance (£)</label>
              <input
                type="number"
                value={form.originalBalance || ''}
                onChange={e => setForm(f => ({ ...f, originalBalance: parseFloat(e.target.value) || 0 }))}
                placeholder="Leave blank to use current"
                min="0"
                step="0.01"
                className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white placeholder-slate-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Interest Rate (%)</label>
              <input
                type="number"
                value={form.interestRate || ''}
                onChange={e => setForm(f => ({ ...f, interestRate: parseFloat(e.target.value) || 0 }))}
                placeholder="e.g. 5.5"
                min="0"
                step="0.01"
                className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white placeholder-slate-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Monthly Payment (£)</label>
              <input
                type="number"
                value={form.monthlyPayment || ''}
                onChange={e => setForm(f => ({ ...f, monthlyPayment: parseFloat(e.target.value) || 0 }))}
                placeholder="0.00"
                min="0"
                step="0.01"
                className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white placeholder-slate-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Start Date</label>
              <input
                type="date"
                value={form.startDate}
                onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))}
                className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">End Date (optional)</label>
              <input
                type="date"
                value={form.endDate || ''}
                onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))}
                className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>
          <div className="flex gap-2 justify-end">
            <button onClick={() => setShowForm(false)} className="rounded-lg px-4 py-2 text-sm text-slate-400 hover:text-white bg-slate-700 hover:bg-slate-600 transition-colors">
              Cancel
            </button>
            <button onClick={add} className="rounded-lg px-4 py-2 text-sm font-medium bg-indigo-600 hover:bg-indigo-500 text-white transition-colors">
              Save
            </button>
          </div>
        </div>
      )}

      {/* Debt cards */}
      <div className="space-y-3">
        {data.debts.length === 0 ? (
          <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 py-16 text-center text-slate-500 text-sm">
            No debts added yet
          </div>
        ) : (
          data.debts.map(debt => {
            const pct = progressPct(debt.totalBalance, debt.originalBalance);
            const monthsLeft = debt.monthlyPayment > 0 ? Math.ceil(debt.totalBalance / debt.monthlyPayment) : null;
            return (
              <div key={debt.id} className="rounded-2xl bg-slate-800/60 border border-slate-700/50 p-5">
                <div className="flex items-start gap-3 mb-4">
                  <span className={`rounded-xl p-2.5 ${TYPE_COLORS[debt.type]}`}>
                    {TYPE_ICONS[debt.type]}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-semibold text-white">{debt.name}</h4>
                      <button onClick={() => remove(debt.id)} className="text-slate-600 hover:text-rose-400 transition-colors shrink-0">
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div className="flex gap-3 mt-1 text-xs text-slate-400 flex-wrap">
                      <span>{TYPE_LABELS[debt.type]}</span>
                      <span>{debt.interestRate}% APR</span>
                      {debt.endDate && <span>Ends {new Date(debt.endDate).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}</span>}
                      {monthsLeft !== null && <span>{monthsLeft} months left</span>}
                    </div>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="mb-3">
                  <div className="flex justify-between text-xs text-slate-400 mb-1">
                    <span>Paid off</span>
                    <span>{pct.toFixed(0)}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-700">
                    <div
                      className="h-2 rounded-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-xs text-slate-400 mt-1">
                    <span>{fmt(debt.originalBalance - debt.totalBalance)} paid</span>
                    <span>{fmt(debt.totalBalance)} remaining</span>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex gap-4 text-sm">
                    <div>
                      <div className="text-xs text-slate-400">Monthly Payment</div>
                      <div className="font-mono font-semibold text-white">{fmt(debt.monthlyPayment)}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-400">Monthly Interest</div>
                      <div className="font-mono font-semibold text-amber-400">{fmt(debt.totalBalance * (debt.interestRate / 100 / 12))}</div>
                    </div>
                  </div>
                  {editing === debt.id ? (
                    <BalanceEditor
                      current={debt.totalBalance}
                      onSave={(v) => updateBalance(debt.id, v)}
                      onCancel={() => setEditing(null)}
                    />
                  ) : (
                    <button
                      onClick={() => setEditing(debt.id)}
                      className="text-xs text-indigo-400 hover:text-indigo-300 underline underline-offset-2"
                    >
                      Update balance
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

function BalanceEditor({ current, onSave, onCancel }: { current: number; onSave: (v: number) => void; onCancel: () => void }) {
  const [val, setVal] = useState(current.toString());
  return (
    <div className="flex items-center gap-2">
      <input
        type="number"
        value={val}
        onChange={e => setVal(e.target.value)}
        className="w-28 rounded-lg bg-slate-700 border border-slate-600 px-2 py-1 text-sm text-white"
        min="0"
        step="0.01"
        autoFocus
      />
      <button onClick={() => onSave(parseFloat(val) || 0)} className="text-xs bg-emerald-600 hover:bg-emerald-500 text-white px-2 py-1 rounded-lg transition-colors">Save</button>
      <button onClick={onCancel} className="text-xs text-slate-400 hover:text-white px-2 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 transition-colors">Cancel</button>
    </div>
  );
}
