import { useState, useMemo } from 'react';
import { Plus, Trash2, CheckCircle2, Circle, Calendar, Lightbulb, Merge, Pencil, Check, X } from 'lucide-react';
import type { AppData, Bill, AppSettings } from '../store';
import { generateId, BILL_CATEGORIES } from '../store';

interface Props {
  data: AppData;
  settings: AppSettings;
  onChange: (data: AppData) => void;
}

const EMPTY: Omit<Bill, 'id'> = {
  name: '',
  amount: 0,
  dueDay: 1,
  category: '',
  isPaid: false,
  frequency: 'monthly',
};

function fmt(n: number) {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(n);
}

const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

function normKey(desc: string): string {
  return desc
    .toLowerCase()
    .replace(/\b\d{4,}\b/g, '')
    .replace(/[^a-z\s&']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
}

function roundUp(n: number, to: number): number {
  return Math.ceil(n / to) * to;
}

interface SuggestedBill {
  name: string;
  avgAmount: number;
  dueDay: number;
  count: number;
  key: string;
}

interface MergeModal {
  ids: string[];
  name: string;
  amount: string;
  dueDay: number;
  category: string;
  frequency: Bill['frequency'];
  avgAmount: number;
  maxAmount: number;
}

interface EditState {
  id: string;
  name: string;
  amount: string;
  dueDay: number;
  category: string;
  frequency: Bill['frequency'];
}

export default function Bills({ data, settings, onChange }: Props) {
  const categories = settings.billCategories ?? BILL_CATEGORIES;
  const [form, setForm] = useState<Omit<Bill, 'id'>>(EMPTY);
  const [showForm, setShowForm] = useState(false);
  const [mergeMode, setMergeMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [mergeModal, setMergeModal] = useState<MergeModal | null>(null);
  const [editState, setEditState] = useState<EditState | null>(null);

  // ── Detect suggested bills from transactions ─────────────────────────────
  const suggestions = useMemo<SuggestedBill[]>(() => {
    const groups = new Map<string, typeof data.transactions>();
    for (const t of data.transactions) {
      if (t.type !== 'expense') continue;
      const key = normKey(t.description);
      if (!key) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(t);
    }

    const existingKeys = new Set(data.bills.map(b => normKey(b.name)));

    const result: SuggestedBill[] = [];
    for (const [key, txs] of groups.entries()) {
      if (existingKeys.has(key)) continue;
      const months = new Set(txs.map(t => t.date.slice(0, 7)));
      if (months.size < 2 && txs.length < 3) continue;
      const avgAmount = txs.reduce((s, t) => s + t.amount, 0) / txs.length;
      const days = txs.map(t => new Date(t.date).getDate());
      const dayFreq = new Map<number, number>();
      days.forEach(d => dayFreq.set(d, (dayFreq.get(d) ?? 0) + 1));
      const dueDay = [...dayFreq.entries()].sort((a, b) => b[1] - a[1])[0][0];
      const displayName = txs.reduce<string>((best, t) => {
        const k = normKey(t.description);
        return k.length > normKey(best).length ? t.description : best;
      }, txs[0].description);
      result.push({ key, name: displayName, avgAmount, dueDay, count: txs.length });
    }

    return result.sort((a, b) => b.avgAmount - a.avgAmount).slice(0, 10);
  }, [data.transactions, data.bills]);

  function addSuggestion(s: SuggestedBill) {
    const bill: Bill = {
      id: generateId(),
      name: s.name,
      amount: Math.round(s.avgAmount * 100) / 100,
      dueDay: s.dueDay,
      category: 'Other',
      isPaid: false,
      frequency: 'monthly',
    };
    onChange({ ...data, bills: [...data.bills, bill] });
  }

  function add() {
    if (!form.name || !form.amount || !form.category) return;
    const updated = [...data.bills, { ...form, id: generateId(), amount: Number(form.amount) }];
    onChange({ ...data, bills: updated });
    setForm(EMPTY);
    setShowForm(false);
  }

  function remove(id: string) {
    onChange({ ...data, bills: data.bills.filter(b => b.id !== id) });
  }

  function togglePaid(id: string) {
    onChange({
      ...data,
      bills: data.bills.map(b =>
        b.id === id
          ? { ...b, isPaid: !b.isPaid, paidDate: !b.isPaid ? new Date().toISOString().slice(0, 10) : undefined }
          : b
      ),
    });
  }

  function resetAllPaid() {
    onChange({ ...data, bills: data.bills.map(b => ({ ...b, isPaid: false, paidDate: undefined })) });
  }

  // ── Merge ─────────────────────────────────────────────────────────────────
  function toggleSelect(id: string) {
    setSelected(s => {
      const next = new Set(s);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function openMerge() {
    const bills = data.bills.filter(b => selected.has(b.id));
    if (bills.length < 2) return;
    const amounts = bills.map(b => b.amount);
    const avgAmount = amounts.reduce((s, a) => s + a, 0) / amounts.length;
    const maxAmount = Math.max(...amounts);
    setMergeModal({
      ids: bills.map(b => b.id),
      name: bills[0].name,
      amount: String(Math.round(avgAmount * 100) / 100),
      dueDay: bills[0].dueDay,
      category: bills[0].category || 'Other',
      frequency: bills[0].frequency,
      avgAmount,
      maxAmount,
    });
  }

  function confirmMerge() {
    if (!mergeModal) return;
    const newBill: Bill = {
      id: generateId(),
      name: mergeModal.name,
      amount: parseFloat(mergeModal.amount) || 0,
      dueDay: mergeModal.dueDay,
      category: mergeModal.category,
      frequency: mergeModal.frequency,
      isPaid: false,
    };
    const remaining = data.bills.filter(b => !mergeModal.ids.includes(b.id));
    onChange({ ...data, bills: [...remaining, newBill] });
    setMergeModal(null);
    setSelected(new Set());
    setMergeMode(false);
  }

  function exitMergeMode() {
    setMergeMode(false);
    setSelected(new Set());
  }

  // ── Inline edit ───────────────────────────────────────────────────────────
  function openEdit(bill: Bill) {
    setEditState({
      id: bill.id,
      name: bill.name,
      amount: String(bill.amount),
      dueDay: bill.dueDay,
      category: bill.category,
      frequency: bill.frequency,
    });
  }

  function saveEdit() {
    if (!editState) return;
    onChange({
      ...data,
      bills: data.bills.map(b =>
        b.id === editState.id
          ? { ...b, name: editState.name, amount: parseFloat(editState.amount) || b.amount, dueDay: editState.dueDay, category: editState.category, frequency: editState.frequency }
          : b
      ),
    });
    setEditState(null);
  }

  // ── Derived ───────────────────────────────────────────────────────────────
  const totalMonthly = data.bills
    .filter(b => b.frequency === 'monthly')
    .reduce((s, b) => s + b.amount, 0);
  const totalAnnual = data.bills.reduce((s, b) => {
    const mult = b.frequency === 'monthly' ? 12 : b.frequency === 'quarterly' ? 4 : 1;
    return s + b.amount * mult;
  }, 0);
  const paidCount = data.bills.filter(b => b.isPaid).length;
  const sorted = [...data.bills].sort((a, b) => a.dueDay - b.dueDay);

  const byDay = sorted.reduce<Record<number, Bill[]>>((acc, b) => {
    if (!acc[b.dueDay]) acc[b.dueDay] = [];
    acc[b.dueDay].push(b);
    return acc;
  }, {});

  return (
    <div className="space-y-4">

      {/* Merge modal */}
      {mergeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-800 border border-slate-700 shadow-2xl p-6 space-y-5">
            <h2 className="text-sm font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-2">
              <Merge size={14} className="text-indigo-400" /> Merge {mergeModal.ids.length} Bills
            </h2>

            {/* Name */}
            <div>
              <label className="block text-xs text-slate-400 mb-1">Merged Bill Name</label>
              <input
                type="text"
                value={mergeModal.name}
                onChange={e => setMergeModal(m => m && ({ ...m, name: e.target.value }))}
                className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white"
              />
            </div>

            {/* Amount with round-up helpers */}
            <div>
              <label className="block text-xs text-slate-400 mb-1">Amount (£)</label>
              <input
                type="number"
                value={mergeModal.amount}
                onChange={e => setMergeModal(m => m && ({ ...m, amount: e.target.value }))}
                min="0" step="0.01"
                className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white mb-2"
              />
              <div className="flex flex-wrap gap-1.5">
                <span className="text-xs text-slate-500 self-center">Quick set:</span>
                <button onClick={() => setMergeModal(m => m && ({ ...m, amount: String(Math.round(m.avgAmount * 100) / 100) }))}
                  className="rounded-full bg-slate-700 hover:bg-slate-600 border border-slate-600 px-2.5 py-0.5 text-xs text-slate-300 transition-colors">
                  Avg {fmt(mergeModal.avgAmount)}
                </button>
                <button onClick={() => setMergeModal(m => m && ({ ...m, amount: String(Math.round(m.maxAmount * 100) / 100) }))}
                  className="rounded-full bg-slate-700 hover:bg-slate-600 border border-slate-600 px-2.5 py-0.5 text-xs text-slate-300 transition-colors">
                  Max {fmt(mergeModal.maxAmount)}
                </button>
                {[1, 5, 10].map(to => (
                  <button key={to} onClick={() => setMergeModal(m => m && ({ ...m, amount: String(roundUp(m.avgAmount, to)) }))}
                    className="rounded-full bg-indigo-700/40 hover:bg-indigo-700/60 border border-indigo-600/40 px-2.5 py-0.5 text-xs text-indigo-300 transition-colors">
                    Round up £{to}
                  </button>
                ))}
              </div>
            </div>

            {/* Due day / frequency / category */}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Due Day</label>
                <input type="number" min="1" max="31"
                  value={mergeModal.dueDay}
                  onChange={e => setMergeModal(m => m && ({ ...m, dueDay: parseInt(e.target.value) || 1 }))}
                  className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Frequency</label>
                <select value={mergeModal.frequency}
                  onChange={e => setMergeModal(m => m && ({ ...m, frequency: e.target.value as Bill['frequency'] }))}
                  className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white">
                  <option value="monthly">Monthly</option>
                  <option value="quarterly">Quarterly</option>
                  <option value="annual">Annual</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Category</label>
                <select value={mergeModal.category}
                  onChange={e => setMergeModal(m => m && ({ ...m, category: e.target.value }))}
                  className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white">
                  {categories.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>

            <div className="flex gap-2 justify-end pt-1">
              <button onClick={() => setMergeModal(null)}
                className="rounded-lg px-4 py-2 text-sm text-slate-400 hover:text-white bg-slate-700 hover:bg-slate-600 transition-colors">
                Cancel
              </button>
              <button onClick={confirmMerge}
                className="flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium bg-indigo-600 hover:bg-indigo-500 text-white transition-colors">
                <Merge size={13} /> Merge Bills
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4">
        <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 p-4 text-center">
          <div className="text-2xl font-bold text-white">{fmt(totalMonthly)}</div>
          <div className="text-xs text-slate-400 mt-1">Monthly Bills</div>
        </div>
        <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 p-4 text-center">
          <div className="text-2xl font-bold text-white">{fmt(totalAnnual)}</div>
          <div className="text-xs text-slate-400 mt-1">Annual Total</div>
        </div>
        <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 p-4 text-center">
          <div className={`text-2xl font-bold ${paidCount === data.bills.length && data.bills.length > 0 ? 'text-emerald-400' : 'text-amber-400'}`}>
            {paidCount}/{data.bills.length}
          </div>
          <div className="text-xs text-slate-400 mt-1">Paid This Month</div>
        </div>
      </div>

      {/* Payment schedule strip */}
      {data.bills.length > 0 && (
        <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 p-4">
          <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
            <Calendar size={12} /> Payment Schedule
          </h3>
          <div className="space-y-2">
            {Object.entries(byDay)
              .sort((a, b) => Number(a[0]) - Number(b[0]))
              .map(([day, bills]) => (
                <div key={day} className="flex items-start gap-3">
                  <div className="shrink-0 w-12 text-center">
                    <span className="text-sm font-bold text-indigo-300">{ordinal(Number(day))}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {bills.map(b => (
                      <span key={b.id}
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium border ${
                          b.isPaid
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30 line-through'
                            : 'bg-slate-700/60 text-slate-300 border-slate-600'
                        }`}>
                        {b.name} — {fmt(b.amount)}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Suggested bills from statements */}
      {suggestions.length > 0 && (
        <div className="rounded-2xl bg-amber-950/30 border border-amber-700/30 p-4 space-y-3">
          <h3 className="text-xs font-semibold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
            <Lightbulb size={12} /> Suggested from your statements
          </h3>
          <p className="text-xs text-slate-400">These recurring transactions were detected but aren't in your bills list yet.</p>
          <div className="space-y-2">
            {suggestions.map(s => (
              <div key={s.key} className="flex items-center justify-between gap-3 rounded-xl bg-slate-800/60 border border-slate-700/50 px-4 py-2.5">
                <div className="min-w-0">
                  <div className="text-sm text-white truncate">{s.name}</div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    avg {fmt(s.avgAmount)} · {s.count}× detected · typically {ordinal(s.dueDay)}
                  </div>
                </div>
                <button onClick={() => addSuggestion(s)}
                  className="shrink-0 rounded-xl bg-amber-600 hover:bg-amber-500 px-3 py-1.5 text-xs font-medium text-white transition-colors">
                  Add as Bill
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex gap-3 items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={resetAllPaid} className="text-xs text-slate-400 hover:text-slate-200 underline underline-offset-2">
            Reset all to unpaid
          </button>
          {mergeMode ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">{selected.size} selected</span>
              <button
                onClick={openMerge}
                disabled={selected.size < 2}
                className="flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed px-3 py-1.5 text-xs font-medium text-white transition-colors"
              >
                <Merge size={12} /> Merge {selected.size > 0 ? selected.size : ''}
              </button>
              <button onClick={exitMergeMode} className="text-xs text-slate-400 hover:text-slate-200 underline underline-offset-2">
                Cancel
              </button>
            </div>
          ) : (
            data.bills.length >= 2 && (
              <button onClick={() => setMergeMode(true)}
                className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 transition-colors">
                <Merge size={12} /> Merge Bills
              </button>
            )
          )}
        </div>
        <button
          onClick={() => setShowForm(v => !v)}
          className="flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-sm font-medium text-white transition-colors"
        >
          <Plus size={16} /> Add Bill
        </button>
      </div>

      {/* Add form */}
      {showForm && (
        <div className="rounded-2xl bg-slate-800/70 border border-slate-700/50 p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">New Bill</h3>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Bill Name</label>
              <input type="text" value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Netflix"
                className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white placeholder-slate-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Amount (£)</label>
              <input type="number" value={form.amount || ''}
                onChange={e => setForm(f => ({ ...f, amount: parseFloat(e.target.value) || 0 }))}
                placeholder="0.00" min="0" step="0.01"
                className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white placeholder-slate-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Due Day of Month</label>
              <input type="number" value={form.dueDay}
                onChange={e => setForm(f => ({ ...f, dueDay: parseInt(e.target.value) || 1 }))}
                min="1" max="31"
                className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Frequency</label>
              <select value={form.frequency}
                onChange={e => setForm(f => ({ ...f, frequency: e.target.value as Bill['frequency'] }))}
                className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white">
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="annual">Annual</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs text-slate-400 mb-1">Category</label>
              <select value={form.category}
                onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white">
                <option value="">Select category...</option>
                {categories.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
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

      {/* Bills list */}
      <div className="space-y-2">
        {sorted.length === 0 ? (
          <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 py-16 text-center text-slate-500 text-sm">
            No bills added yet
          </div>
        ) : (
          sorted.map(bill => {
            const isEditing = editState?.id === bill.id;
            const isSelected = selected.has(bill.id);

            return (
              <div key={bill.id}
                className={`rounded-2xl border p-4 transition-colors ${
                  isSelected
                    ? 'bg-indigo-950/40 border-indigo-500/50'
                    : bill.isPaid
                    ? 'bg-emerald-950/30 border-emerald-700/30'
                    : 'bg-slate-800/60 border-slate-700/50'
                }`}
              >
                {isEditing && editState ? (
                  /* ── Inline edit form ── */
                  <div className="space-y-3">
                    <div className="grid gap-3 grid-cols-2">
                      <div className="col-span-2">
                        <label className="block text-xs text-slate-400 mb-1">Name</label>
                        <input type="text" value={editState.name}
                          onChange={e => setEditState(s => s && ({ ...s, name: e.target.value }))}
                          className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-1.5 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Amount (£)</label>
                        <input type="number" value={editState.amount} min="0" step="0.01"
                          onChange={e => setEditState(s => s && ({ ...s, amount: e.target.value }))}
                          className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-1.5 text-sm text-white"
                        />
                        {/* Round-up helpers */}
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {[1, 5, 10].map(to => {
                            const cur = parseFloat(editState.amount) || 0;
                            const rounded = roundUp(cur, to);
                            return (
                              <button key={to}
                                onClick={() => setEditState(s => s && ({ ...s, amount: String(rounded) }))}
                                className="rounded-full bg-indigo-700/40 hover:bg-indigo-700/60 border border-indigo-600/40 px-2 py-0.5 text-xs text-indigo-300 transition-colors">
                                ↑ £{to} → {fmt(rounded)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Due Day</label>
                        <input type="number" min="1" max="31" value={editState.dueDay}
                          onChange={e => setEditState(s => s && ({ ...s, dueDay: parseInt(e.target.value) || 1 }))}
                          className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-1.5 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Frequency</label>
                        <select value={editState.frequency}
                          onChange={e => setEditState(s => s && ({ ...s, frequency: e.target.value as Bill['frequency'] }))}
                          className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-1.5 text-sm text-white">
                          <option value="monthly">Monthly</option>
                          <option value="quarterly">Quarterly</option>
                          <option value="annual">Annual</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Category</label>
                        <select value={editState.category}
                          onChange={e => setEditState(s => s && ({ ...s, category: e.target.value }))}
                          className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-1.5 text-sm text-white">
                          {categories.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </div>
                    </div>
                    <div className="flex gap-2 justify-end">
                      <button onClick={() => setEditState(null)}
                        className="flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs text-slate-400 hover:text-white bg-slate-700 hover:bg-slate-600 transition-colors">
                        <X size={12} /> Cancel
                      </button>
                      <button onClick={saveEdit}
                        className="flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white transition-colors">
                        <Check size={12} /> Save
                      </button>
                    </div>
                  </div>
                ) : (
                  /* ── Normal row ── */
                  <div className="flex items-center gap-4">
                    {mergeMode ? (
                      <input type="checkbox" checked={isSelected}
                        onChange={() => toggleSelect(bill.id)}
                        className="w-4 h-4 rounded accent-indigo-500 shrink-0 cursor-pointer"
                      />
                    ) : (
                      <button onClick={() => togglePaid(bill.id)} className="shrink-0">
                        {bill.isPaid
                          ? <CheckCircle2 size={22} className="text-emerald-400" />
                          : <Circle size={22} className="text-slate-500 hover:text-slate-300" />
                        }
                      </button>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className={`font-medium ${bill.isPaid ? 'line-through text-slate-400' : 'text-white'}`}>
                        {bill.name}
                      </div>
                      <div className="flex items-center gap-3 mt-0.5 text-xs text-slate-400">
                        <span className="rounded-full bg-slate-700 px-2 py-0.5">{bill.category}</span>
                        <span className="capitalize">{bill.frequency}</span>
                        <span className="flex items-center gap-1">
                          <Calendar size={11} /> Due {ordinal(bill.dueDay)}
                        </span>
                        {bill.paidDate && <span className="text-emerald-400">Paid {new Date(bill.paidDate).toLocaleDateString('en-GB')}</span>}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono font-semibold text-white">{fmt(bill.amount)}</div>
                      <div className="text-xs text-slate-400">per {bill.frequency === 'monthly' ? 'month' : bill.frequency === 'quarterly' ? 'quarter' : 'year'}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button onClick={() => openEdit(bill)} className="text-slate-500 hover:text-indigo-400 transition-colors">
                        <Pencil size={14} />
                      </button>
                      <button onClick={() => remove(bill.id)} className="text-slate-600 hover:text-rose-400 transition-colors">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
