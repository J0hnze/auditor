import { useState, useRef, useEffect } from 'react';
import { Plus, Trash2, ArrowUpCircle, ArrowDownCircle, Filter, Tag, Receipt } from 'lucide-react';
import type { AppData, Transaction, Person, Bill } from '../store';
import { generateId, INCOME_CATEGORIES, EXPENSE_CATEGORIES, PEOPLE, TAGS, tagStyle, personLabel, BILL_CATEGORIES } from '../store';
import TagBadge from './TagBadge';

interface Props {
  data: AppData;
  onChange: (data: AppData) => void;
}

const EMPTY: Omit<Transaction, 'id'> = {
  date: new Date().toISOString().slice(0, 10),
  description: '',
  amount: 0,
  category: '',
  type: 'income',
  person: 'person1',
  tags: [],
};

const PERSON_COLORS: Record<Person, string> = {
  person1: 'bg-indigo-500/20 text-indigo-300',
  person2: 'bg-pink-500/20 text-pink-300',
  joint:   'bg-slate-500/20 text-slate-300',
};

function fmt(n: number) {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(n);
}

function normKey(desc: string): string {
  return desc.toLowerCase().replace(/\s+/g, ' ').trim();
}

interface FlagBillState {
  txId: string;
  name: string;
  amount: number;
  dueDay: number;
  category: string;
  frequency: Bill['frequency'];
  applyAll: boolean;
}

export default function Transactions({ data, onChange }: Props) {
  const { settings } = data;
  const [form, setForm] = useState<Omit<Transaction, 'id'>>(EMPTY);
  const [showForm, setShowForm] = useState(false);
  const [filterType, setFilterType]     = useState<'all' | 'income' | 'expense'>('all');
  const [filterPerson, setFilterPerson] = useState<'all' | Person>('all');
  const [filterYear, setFilterYear]     = useState<string>(String(new Date().getFullYear()));
  const [filterTag, setFilterTag]       = useState<string>('all');
  const [editingTagsId, setEditingTagsId] = useState<string | null>(null);
  const [flagBill, setFlagBill]           = useState<FlagBillState | null>(null);

  const years = Array.from(new Set(data.transactions.map(t => new Date(t.date).getFullYear().toString()))).sort().reverse();
  if (!years.includes(filterYear) && years.length > 0) years.unshift(filterYear);

  const allTags = Array.from(new Set(data.transactions.flatMap(t => t.tags ?? []))).sort();

  const filtered = data.transactions
    .filter(t => filterType === 'all' || t.type === filterType)
    .filter(t => filterPerson === 'all' || t.person === filterPerson)
    .filter(t => !filterYear || new Date(t.date).getFullYear().toString() === filterYear)
    .filter(t => filterTag === 'all' || (t.tags ?? []).includes(filterTag))
    .sort((a, b) => b.date.localeCompare(a.date));

  function add() {
    if (!form.description || !form.amount || !form.category) return;
    onChange({ ...data, transactions: [...data.transactions, { ...form, id: generateId(), amount: Number(form.amount), tags: form.tags ?? [] }] });
    setForm(EMPTY);
    setShowForm(false);
  }

  function remove(id: string) {
    onChange({ ...data, transactions: data.transactions.filter(t => t.id !== id) });
  }

  function addTagToTx(id: string, tag: string) {
    onChange({
      ...data,
      transactions: data.transactions.map(t =>
        t.id === id ? { ...t, tags: [...new Set([...(t.tags ?? []), tag])] } : t
      ),
    });
  }

  function removeTagFromTx(id: string, tag: string) {
    onChange({
      ...data,
      transactions: data.transactions.map(t =>
        t.id === id ? { ...t, tags: (t.tags ?? []).filter(tg => tg !== tag) } : t
      ),
    });
  }

  function toggleFormTag(tag: string) {
    const current = form.tags ?? [];
    setForm(f => ({ ...f, tags: current.includes(tag) ? current.filter(t => t !== tag) : [...current, tag] }));
  }

  function openFlagBill(t: Transaction) {
    const day = new Date(t.date).getDate();
    setFlagBill({
      txId: t.id,
      name: t.description,
      amount: t.amount,
      dueDay: day,
      category: BILL_CATEGORIES.find(c => c.toLowerCase() === t.category.toLowerCase()) ?? 'Other',
      frequency: 'monthly',
      applyAll: false,
    });
  }

  function confirmFlagBill() {
    if (!flagBill) return;
    const newBill: Bill = {
      id: generateId(),
      name: flagBill.name,
      amount: flagBill.amount,
      dueDay: flagBill.dueDay,
      category: flagBill.category,
      isPaid: false,
      frequency: flagBill.frequency,
    };
    let txs = data.transactions;
    if (flagBill.applyAll) {
      const key = normKey(flagBill.name);
      txs = txs.map(t =>
        normKey(t.description) === key
          ? { ...t, tags: [...new Set([...(t.tags ?? []), 'recurring'])] }
          : t
      );
    }
    onChange({ ...data, bills: [...data.bills, newBill], transactions: txs });
    setFlagBill(null);
  }

  const categories = form.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  // Tag spend summary for active filter
  const tagSpend = TAGS.map(tg => ({
    ...tg,
    total: filtered
      .filter(t => t.type === 'expense' && (t.tags ?? []).includes(tg.label))
      .reduce((s, t) => s + t.amount, 0),
  })).filter(tg => tg.total > 0).sort((a, b) => b.total - a.total);

  return (
    <div className="space-y-4">

      {/* Tag spend bar */}
      {tagSpend.length > 0 && (
        <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 p-4">
          <div className="flex items-center gap-2 mb-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">
            <Tag size={12} /> Spending by tag
          </div>
          <div className="flex flex-wrap gap-2">
            {tagSpend.map(tg => (
              <button
                key={tg.label}
                onClick={() => setFilterTag(filterTag === tg.label ? 'all' : tg.label)}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition-colors ${
                  filterTag === tg.label
                    ? `${tg.bg} ${tg.color} border-current`
                    : 'border-slate-700 bg-slate-800 text-slate-400 hover:border-slate-500'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${tg.bg.replace('/20', '')}`} />
                <span>{tg.label}</span>
                <span className="font-mono font-semibold">{fmt(tg.total)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <div className="flex gap-2 items-center flex-wrap">
          <Filter size={16} className="text-slate-400" />
          <select value={filterType} onChange={e => setFilterType(e.target.value as typeof filterType)}
            className="rounded-lg bg-slate-800 border border-slate-700 text-sm px-3 py-1.5 text-slate-200">
            <option value="all">All types</option>
            <option value="income">Income</option>
            <option value="expense">Expense</option>
          </select>
          <select value={filterPerson} onChange={e => setFilterPerson(e.target.value as typeof filterPerson)}
            className="rounded-lg bg-slate-800 border border-slate-700 text-sm px-3 py-1.5 text-slate-200">
            <option value="all">All people</option>
            {PEOPLE.map(p => <option key={p} value={p}>{personLabel(p, settings)}</option>)}
          </select>
          <select value={filterYear} onChange={e => setFilterYear(e.target.value)}
            className="rounded-lg bg-slate-800 border border-slate-700 text-sm px-3 py-1.5 text-slate-200">
            {years.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          {allTags.length > 0 && (
            <select value={filterTag} onChange={e => setFilterTag(e.target.value)}
              className="rounded-lg bg-slate-800 border border-slate-700 text-sm px-3 py-1.5 text-slate-200">
              <option value="all">All tags</option>
              {allTags.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          )}
        </div>
        <button onClick={() => setShowForm(v => !v)}
          className="flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-sm font-medium text-white transition-colors">
          <Plus size={16} /> Add Transaction
        </button>
      </div>

      {/* Results count */}
      <p className="text-xs text-slate-500">
        {filtered.length} transaction{filtered.length !== 1 ? 's' : ''} · {fmt(filtered.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0))} out · {fmt(filtered.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0))} in
      </p>

      {/* Add form */}
      {showForm && (
        <div className="rounded-2xl bg-slate-800/70 border border-slate-700/50 p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">New Transaction</h3>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Type</label>
              <div className="flex gap-2">
                {(['income', 'expense'] as const).map(t => (
                  <button key={t} onClick={() => setForm(f => ({ ...f, type: t, category: '' }))}
                    className={`flex-1 rounded-lg py-2 text-sm font-medium capitalize transition-colors ${form.type === t ? t === 'income' ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white' : 'bg-slate-700 text-slate-300 hover:bg-slate-600'}`}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Person</label>
              <div className="flex gap-2">
                {PEOPLE.map(p => (
                  <button key={p} onClick={() => setForm(f => ({ ...f, person: p }))}
                    className={`flex-1 rounded-lg py-2 text-xs font-medium transition-colors ${form.person === p ? p === 'person1' ? 'bg-indigo-600 text-white' : p === 'person2' ? 'bg-pink-600 text-white' : 'bg-slate-500 text-white' : 'bg-slate-700 text-slate-300 hover:bg-slate-600'}`}>
                    {personLabel(p, settings)}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Date</label>
              <input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))}
                className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white" />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Description</label>
              <input type="text" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                placeholder="e.g. Monthly salary" className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white placeholder-slate-500" />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Amount (£)</label>
              <input type="number" value={form.amount || ''} onChange={e => setForm(f => ({ ...f, amount: parseFloat(e.target.value) || 0 }))}
                placeholder="0.00" min="0" step="0.01" className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white placeholder-slate-500" />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Category</label>
              <select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white">
                <option value="">Select category...</option>
                {categories.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs text-slate-400 mb-2">Tags</label>
              <div className="flex flex-wrap gap-1.5">
                {TAGS.map(tg => {
                  const active = (form.tags ?? []).includes(tg.label);
                  return (
                    <button key={tg.label} onClick={() => toggleFormTag(tg.label)}
                      className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${active ? `${tg.bg} ${tg.color}` : 'bg-slate-700 text-slate-500 hover:text-slate-300'}`}>
                      {tg.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="flex gap-2 justify-end">
            <button onClick={() => setShowForm(false)} className="rounded-lg px-4 py-2 text-sm text-slate-400 hover:text-white bg-slate-700 hover:bg-slate-600 transition-colors">Cancel</button>
            <button onClick={add} className="rounded-lg px-4 py-2 text-sm font-medium bg-indigo-600 hover:bg-indigo-500 text-white transition-colors">Save</button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 text-center text-slate-500 text-sm">No transactions found</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-700/50 text-xs text-slate-400 uppercase tracking-wider">
                <th className="px-4 py-3 text-left">Date</th>
                <th className="px-4 py-3 text-left">Description</th>
                <th className="px-4 py-3 text-left">Tags</th>
                <th className="px-4 py-3 text-left">Bank Ref</th>
                <th className="px-4 py-3 text-left">Person</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(t => (
                <tr key={t.id} className="border-b border-slate-700/30 hover:bg-slate-700/20 transition-colors">
                  <td className="px-4 py-2.5 text-slate-400 text-xs whitespace-nowrap">{new Date(t.date).toLocaleDateString('en-GB')}</td>
                  <td className="px-4 py-2.5 text-white">
                    <span className="flex items-center gap-2">
                      {t.type === 'income'
                        ? <ArrowUpCircle size={14} className="text-emerald-400 shrink-0" />
                        : <ArrowDownCircle size={14} className="text-rose-400 shrink-0" />}
                      <span className="truncate max-w-[160px]">{t.description}</span>
                    </span>
                    <span className="text-xs text-slate-500 pl-6">{t.category}</span>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex flex-wrap gap-1 items-center">
                      {(t.tags ?? []).map(tag => (
                        <TagBadge key={tag} tag={tag} onRemove={() => removeTagFromTx(t.id, tag)} />
                      ))}
                      <TagPicker
                        existingTags={t.tags ?? []}
                        isOpen={editingTagsId === t.id}
                        onOpen={() => setEditingTagsId(t.id)}
                        onClose={() => setEditingTagsId(null)}
                        onAdd={tag => addTagToTx(t.id, tag)}
                        onRemove={tag => removeTagFromTx(t.id, tag)}
                      />
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-500 whitespace-nowrap">
                    {t.bankRef ?? '—'}
                  </td>
                  <td className="px-4 py-2.5">
                    {t.person && (
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${PERSON_COLORS[t.person]}`}>
                        {personLabel(t.person, settings)}
                      </span>
                    )}
                  </td>
                  <td className={`px-4 py-2.5 text-right font-mono font-semibold ${t.type === 'income' ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {t.type === 'income' ? '+' : '-'}{fmt(t.amount)}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="flex items-center gap-2 justify-end">
                      {t.type === 'expense' && (
                        <button
                          onClick={() => openFlagBill(t)}
                          title="Flag as bill"
                          className="flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-xs text-amber-400 hover:bg-amber-500/25 transition-colors"
                        >
                          <Receipt size={11} /> Bill
                        </button>
                      )}
                      <button onClick={() => remove(t.id)} className="text-slate-600 hover:text-rose-400 transition-colors">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Flag as Bill modal */}
      {flagBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl p-6 w-full max-w-md space-y-4">
            <h3 className="text-base font-semibold text-white">Flag as Bill</h3>
            <p className="text-xs text-slate-400">This will add a recurring bill entry based on this transaction.</p>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="md:col-span-2">
                <label className="block text-xs text-slate-400 mb-1">Bill Name</label>
                <input
                  type="text"
                  value={flagBill.name}
                  onChange={e => setFlagBill(f => f ? { ...f, name: e.target.value } : f)}
                  className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Amount (£)</label>
                <input
                  type="number"
                  value={flagBill.amount}
                  onChange={e => setFlagBill(f => f ? { ...f, amount: parseFloat(e.target.value) || 0 } : f)}
                  min="0" step="0.01"
                  className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Due Day of Month</label>
                <input
                  type="number"
                  value={flagBill.dueDay}
                  onChange={e => setFlagBill(f => f ? { ...f, dueDay: parseInt(e.target.value) || 1 } : f)}
                  min="1" max="31"
                  className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Frequency</label>
                <select
                  value={flagBill.frequency}
                  onChange={e => setFlagBill(f => f ? { ...f, frequency: e.target.value as Bill['frequency'] } : f)}
                  className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white"
                >
                  <option value="monthly">Monthly</option>
                  <option value="quarterly">Quarterly</option>
                  <option value="annual">Annual</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Category</label>
                <select
                  value={flagBill.category}
                  onChange={e => setFlagBill(f => f ? { ...f, category: e.target.value } : f)}
                  className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white"
                >
                  {BILL_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={flagBill.applyAll}
                onChange={e => setFlagBill(f => f ? { ...f, applyAll: e.target.checked } : f)}
                className="w-4 h-4 rounded accent-indigo-500"
              />
              Tag all transactions with this description as <span className="text-blue-300 font-medium">recurring</span>
            </label>
            <div className="flex gap-2 justify-end pt-1">
              <button onClick={() => setFlagBill(null)} className="rounded-lg px-4 py-2 text-sm text-slate-400 hover:text-white bg-slate-700 hover:bg-slate-600 transition-colors">Cancel</button>
              <button onClick={confirmFlagBill} className="rounded-lg px-4 py-2 text-sm font-medium bg-amber-600 hover:bg-amber-500 text-white transition-colors">Add as Bill</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Tag Picker (add + remove in one popover) ─────────────────────────────────

function TagPicker({ existingTags, isOpen, onOpen, onClose, onAdd, onRemove }: {
  existingTags: string[];
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  onAdd: (tag: string) => void;
  onRemove: (tag: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [isOpen, onClose]);

  const allLabels = TAGS.map(t => t.label).filter(t => !search || t.includes(search.toLowerCase()));

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={isOpen ? onClose : onOpen}
        className="rounded-full bg-slate-700 hover:bg-slate-600 text-slate-400 hover:text-white px-2 py-0.5 text-xs transition-colors"
      >
        + tag
      </button>
      {isOpen && (
        <div className="absolute z-30 top-full left-0 mt-1 w-48 rounded-xl bg-slate-800 border border-slate-700 shadow-xl">
          <div className="p-2">
            <input
              autoFocus
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Filter tags…"
              className="w-full rounded-lg bg-slate-700 border border-slate-600 px-2 py-1 text-xs text-white placeholder-slate-500"
            />
          </div>
          <div className="max-h-52 overflow-y-auto py-1">
            {allLabels.map(tag => {
              const s = tagStyle(tag);
              const active = existingTags.includes(tag);
              return (
                <button
                  key={tag}
                  onClick={() => {
                    active ? onRemove(tag) : onAdd(tag);
                    setSearch('');
                    if (!active) onClose();
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-slate-700 transition-colors flex items-center gap-2"
                >
                  <span className={`w-3 h-3 rounded-sm border flex-shrink-0 flex items-center justify-center text-xs ${active ? `${s.bg} border-transparent` : 'border-slate-600'}`}>
                    {active && '✓'}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${s.bg} ${s.color}`}>{tag}</span>
                </button>
              );
            })}
            {allLabels.length === 0 && <p className="px-3 py-2 text-xs text-slate-500">No tags match</p>}
          </div>
        </div>
      )}
    </div>
  );
}
