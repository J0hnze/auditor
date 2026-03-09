import { useMemo, useState } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell
} from 'recharts';
import { Settings } from 'lucide-react';
import type { AppData, TaxConfig, Person } from '../store';
import { calculateTax } from '../store';

interface Props {
  data: AppData;
  onChange: (data: AppData) => void;
}

function fmt(n: number) {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(n);
}

const TAX_CONFIG_FIELDS: { label: string; field: keyof TaxConfig; step: number }[] = [
  { label: 'Tax Year',                field: 'taxYear',             step: 1 },
  { label: 'Personal Allowance (£)',  field: 'personalAllowance',   step: 1 },
  { label: 'Basic Rate Band (£)',      field: 'basicRateBand',       step: 1 },
  { label: 'Basic Rate (%)',           field: 'basicRate',           step: 0.5 },
  { label: 'Higher Rate (%)',          field: 'higherRate',          step: 0.5 },
  { label: 'Additional Rate (%)',      field: 'additionalRate',      step: 0.5 },
  { label: 'Additional Threshold (£)', field: 'additionalThreshold', step: 1 },
  { label: 'NI Threshold (£)',         field: 'niThreshold',         step: 1 },
  { label: 'NI Rate (%)',              field: 'niRate',              step: 0.5 },
  { label: 'NI Upper Limit (£)',       field: 'niUpperLimit',        step: 1 },
  { label: 'NI Upper Rate (%)',        field: 'niUpperRate',         step: 0.5 },
];

type ActivePerson = 'person1' | 'person2';

export default function Tax({ data, onChange }: Props) {
  const { settings } = data;
  const [activePerson, setActivePerson] = useState<ActivePerson>('person1');
  const [showSettings, setShowSettings] = useState(false);

  const isPerson1 = activePerson === 'person1';
  const config = isPerson1 ? data.taxConfig : data.taxConfigHeather;
  const personName = isPerson1 ? settings.person1Name : settings.person2Name;

  const [draftConfig, setDraftConfig] = useState<TaxConfig>(config);

  function switchPerson(p: ActivePerson) {
    setActivePerson(p);
    setShowSettings(false);
    setDraftConfig(p === 'person1' ? data.taxConfig : data.taxConfigHeather);
  }

  function openSettings() {
    setDraftConfig(config);
    setShowSettings(true);
  }

  function saveConfig() {
    if (isPerson1) {
      onChange({ ...data, taxConfig: draftConfig });
    } else {
      onChange({ ...data, taxConfigHeather: draftConfig });
    }
    setShowSettings(false);
  }

  const currentYear = new Date().getFullYear();
  const personKey: Person = activePerson;

  const personIncome = useMemo(() => {
    return data.transactions.filter(t => t.type === 'income' && t.person === personKey);
  }, [data.transactions, personKey]);

  const yearIncome = useMemo(() =>
    personIncome
      .filter(t => new Date(t.date).getFullYear() === currentYear)
      .reduce((s, t) => s + t.amount, 0),
    [personIncome, currentYear]
  );

  const tax = useMemo(() => calculateTax(yearIncome, config), [yearIncome, config]);

  const monthlyIncome = useMemo(() => {
    return Array.from({ length: 12 }, (_, i) => {
      const label = new Date(currentYear, i, 1).toLocaleString('en-GB', { month: 'short' });
      const income = personIncome
        .filter(t => new Date(t.date).getFullYear() === currentYear && new Date(t.date).getMonth() === i)
        .reduce((s, t) => s + t.amount, 0);
      return { month: label, income };
    });
  }, [personIncome, currentYear]);

  const breakdown = [
    { name: 'Personal Allowance', value: Math.min(yearIncome, config.personalAllowance), color: '#10b981' },
    { name: `Basic Rate (${config.basicRate}%)`,       value: tax.basicTax / (config.basicRate / 100),       color: '#6366f1' },
    { name: `Higher Rate (${config.higherRate}%)`,     value: tax.higherTax / (config.higherRate / 100),     color: '#f59e0b' },
    { name: `Additional Rate (${config.additionalRate}%)`, value: tax.additionalTax / (config.additionalRate / 100), color: '#f43f5e' },
  ].filter(b => b.value > 0);

  return (
    <div className="space-y-5">
      {/* Person switcher */}
      <div className="flex items-center justify-between">
        <div className="flex rounded-xl bg-slate-800 border border-slate-700 p-1 gap-1">
          {(['person1', 'person2'] as ActivePerson[]).map(p => (
            <button
              key={p}
              onClick={() => switchPerson(p)}
              className={`px-5 py-2 rounded-lg text-sm font-medium transition-colors ${
                activePerson === p
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {p === 'person1' ? settings.person1Name : settings.person2Name}
            </button>
          ))}
        </div>
        <button
          onClick={openSettings}
          className="flex items-center gap-2 rounded-xl bg-slate-700 hover:bg-slate-600 px-3 py-2 text-sm text-slate-300 transition-colors"
        >
          <Settings size={15} /> {personName}'s Tax Settings
        </button>
      </div>

      {/* Header */}
      <div>
        <h2 className="text-lg font-semibold text-white">
          {personName}'s Tax — Year {config.taxYear}/{config.taxYear + 1}
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Based on income transactions tagged to {personName} in {currentYear}
        </p>
      </div>

      {/* Settings panel */}
      {showSettings && (
        <div className="rounded-2xl bg-slate-800/70 border border-slate-700/50 p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">
            {personName}'s Tax Configuration (UK PAYE)
          </h3>
          <div className="grid gap-3 md:grid-cols-3">
            {TAX_CONFIG_FIELDS.map(({ label, field, step }) => (
              <div key={field}>
                <label className="block text-xs text-slate-400 mb-1">{label}</label>
                <input
                  type="number"
                  value={draftConfig[field]}
                  onChange={e => setDraftConfig(c => ({ ...c, [field]: parseFloat(e.target.value) || 0 }))}
                  step={step}
                  className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white"
                />
              </div>
            ))}
          </div>
          <div className="flex gap-2 justify-end">
            <button onClick={() => setShowSettings(false)} className="rounded-lg px-4 py-2 text-sm text-slate-400 hover:text-white bg-slate-700 hover:bg-slate-600 transition-colors">
              Cancel
            </button>
            <button onClick={saveConfig} className="rounded-lg px-4 py-2 text-sm font-medium bg-indigo-600 hover:bg-indigo-500 text-white transition-colors">
              Save
            </button>
          </div>
        </div>
      )}

      {/* Key figures */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <TaxCard label="Gross Income"       value={fmt(tax.grossIncome)}    color="text-white" />
        <TaxCard label="Income Tax"         value={fmt(tax.totalIncomeTax)} color="text-rose-400" />
        <TaxCard label="National Insurance" value={fmt(tax.totalNI)}        color="text-amber-400" />
        <TaxCard label="Net Income"         value={fmt(tax.netIncome)}      color="text-emerald-400" />
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {/* Breakdown */}
        <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Breakdown</h3>
          {[
            { label: 'Gross Income',                                    value: tax.grossIncome },
            { label: 'Personal Allowance (tax-free)',                   value: -Math.min(tax.grossIncome, config.personalAllowance) },
            { label: 'Taxable Income',                                   value: tax.taxableIncome },
            null,
            { label: `Basic Rate @ ${config.basicRate}%`,              value: tax.basicTax },
            { label: `Higher Rate @ ${config.higherRate}%`,            value: tax.higherTax },
            { label: `Additional Rate @ ${config.additionalRate}%`,    value: tax.additionalTax },
            null,
            { label: 'Total Income Tax',                                value: tax.totalIncomeTax },
            { label: 'National Insurance',                              value: tax.totalNI },
            null,
            { label: 'Total Deductions',                                value: tax.totalDeductions },
            { label: 'Net Income',                                      value: tax.netIncome },
          ].map((row, i) =>
            row === null ? (
              <div key={i} className="border-t border-slate-700/50" />
            ) : (
              <div key={i} className="flex justify-between text-sm text-slate-400">
                <span>{row.label}</span>
                <span className={`font-mono font-medium ${row.value < 0 ? 'text-emerald-400' : 'text-white'}`}>
                  {row.value < 0 ? `-${fmt(-row.value)}` : fmt(row.value)}
                </span>
              </div>
            )
          )}
          <div className="border-t border-slate-700/50 pt-2 flex justify-between text-sm">
            <span className="text-slate-300">Effective Tax Rate</span>
            <span className="font-mono font-semibold text-amber-400">{tax.effectiveRate.toFixed(2)}%</span>
          </div>
        </div>

        {/* Monthly income chart */}
        <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 p-5">
          <h3 className="mb-4 text-sm font-semibold text-slate-300 uppercase tracking-wider">
            {personName}'s Monthly Income {currentYear}
          </h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={monthlyIncome} barSize={18}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="month" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => `£${(v/1000).toFixed(0)}k`} />
              <Tooltip
                contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 8 }}
                formatter={(v) => fmt(Number(v))}
              />
              <Bar dataKey="income" name="Income" radius={[4, 4, 0, 0]}>
                {monthlyIncome.map((entry, i) => (
                  <Cell key={i} fill={entry.income > 0 ? '#6366f1' : '#1e293b'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Income band visual */}
      {breakdown.length > 0 && (
        <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 p-5">
          <h3 className="mb-4 text-sm font-semibold text-slate-300 uppercase tracking-wider">Income Band Allocation</h3>
          <div className="flex h-10 rounded-xl overflow-hidden gap-0.5">
            {breakdown.map((b, i) => (
              <div
                key={i}
                className="h-full transition-all"
                style={{ width: `${(b.value / tax.grossIncome) * 100}%`, backgroundColor: b.color, minWidth: b.value > 0 ? 2 : 0 }}
                title={`${b.name}: ${fmt(b.value)}`}
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-3 mt-3">
            {breakdown.map((b, i) => (
              <div key={i} className="flex items-center gap-1.5 text-xs text-slate-400">
                <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: b.color }} />
                {b.name}: {fmt(b.value)}
              </div>
            ))}
          </div>
        </div>
      )}

      {yearIncome === 0 && (
        <div className="rounded-2xl border border-slate-700/50 bg-slate-800/40 py-12 text-center text-slate-500 text-sm">
          No income transactions tagged to {personName} for {currentYear}.<br />
          <span className="text-slate-600 text-xs mt-1 block">
            Add transactions and set the Person field to "{personName}", or import from your bank statements.
          </span>
        </div>
      )}
    </div>
  );
}

function TaxCard({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 p-4 text-center">
      <div className={`text-xl font-bold font-mono ${color}`}>{value}</div>
      <div className="text-xs text-slate-400 mt-1">{label}</div>
    </div>
  );
}
