import { useState, useEffect } from 'react';
import { Save, Trash2, AlertTriangle, CheckCircle2, Plus, X, RotateCcw } from 'lucide-react';
import type { AppData } from '../store';
import { BILL_CATEGORIES } from '../store';

interface Props {
  data: AppData;
  onChange: (data: AppData) => void;
}

export default function Settings({ data, onChange }: Props) {
  const [names, setNames] = useState({
    person1Name: data.settings.person1Name,
    person2Name: data.settings.person2Name,
  });
  const [confirmClear, setConfirmClear] = useState<'transactions' | 'bills' | 'debts' | 'all' | null>(null);
  const [nameSaved, setNameSaved] = useState(false);
  const [newCategory, setNewCategory] = useState('');

  useEffect(() => {
    setNames({ person1Name: data.settings.person1Name, person2Name: data.settings.person2Name });
  }, [data.settings.person1Name, data.settings.person2Name]);

  function saveNames() {
    onChange({ ...data, settings: { ...data.settings, ...names } });
    setNameSaved(true);
    setTimeout(() => setNameSaved(false), 2500);
  }

  function clearData(type: 'transactions' | 'bills' | 'debts' | 'all') {
    if (type === 'all') {
      onChange({ ...data, transactions: [], bills: [], debts: [] });
    } else {
      onChange({ ...data, [type]: [] });
    }
    setConfirmClear(null);
  }

  // ── Bill categories ───────────────────────────────────────────────────────
  const categories = data.settings.billCategories ?? BILL_CATEGORIES;

  function addCategory() {
    const trimmed = newCategory.trim();
    if (!trimmed || categories.includes(trimmed)) return;
    onChange({ ...data, settings: { ...data.settings, billCategories: [...categories, trimmed] } });
    setNewCategory('');
  }

  function removeCategory(cat: string) {
    onChange({ ...data, settings: { ...data.settings, billCategories: categories.filter(c => c !== cat) } });
  }

  function resetCategories() {
    onChange({ ...data, settings: { ...data.settings, billCategories: BILL_CATEGORIES } });
  }

  const clearItems = [
    { type: 'transactions' as const, label: 'Clear Transactions', count: data.transactions.length },
    { type: 'bills' as const,        label: 'Clear Bills',        count: data.bills.length },
    { type: 'debts' as const,        label: 'Clear Debts',        count: data.debts.length },
    { type: 'all' as const,          label: 'Clear All Data',     count: data.transactions.length + data.bills.length + data.debts.length },
  ];

  return (
    <div className="space-y-6 max-w-2xl">

      {/* Person Names */}
      <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Person Names</h2>
        <p className="text-xs text-slate-500">
          These names appear throughout the app — for assigning transactions, tax calculations, and reports.
          Changing them won't affect any stored data.
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Person 1 Name</label>
            <input
              type="text"
              value={names.person1Name}
              onChange={e => setNames(n => ({ ...n, person1Name: e.target.value }))}
              placeholder="e.g. John"
              className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white placeholder-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Person 2 Name</label>
            <input
              type="text"
              value={names.person2Name}
              onChange={e => setNames(n => ({ ...n, person2Name: e.target.value }))}
              placeholder="e.g. Heather"
              className="w-full rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white placeholder-slate-500"
            />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={saveNames}
            className="flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-sm font-medium text-white transition-colors"
          >
            <Save size={14} /> Save Names
          </button>
          {nameSaved && (
            <span className="flex items-center gap-1.5 text-xs text-emerald-400">
              <CheckCircle2 size={13} /> Saved!
            </span>
          )}
        </div>
      </div>

      {/* Bill Categories */}
      <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Bill Categories</h2>
          <button
            onClick={resetCategories}
            className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 transition-colors"
            title="Reset to defaults"
          >
            <RotateCcw size={12} /> Reset to defaults
          </button>
        </div>
        <p className="text-xs text-slate-500">
          Customise the categories available when adding or editing bills.
        </p>

        {/* Existing categories */}
        <div className="flex flex-wrap gap-2">
          {categories.map(cat => (
            <div key={cat} className="flex items-center gap-1 rounded-full bg-slate-700 border border-slate-600 pl-3 pr-1.5 py-1">
              <span className="text-xs text-slate-200">{cat}</span>
              <button
                onClick={() => removeCategory(cat)}
                className="text-slate-500 hover:text-rose-400 transition-colors ml-0.5"
                title={`Remove "${cat}"`}
              >
                <X size={11} />
              </button>
            </div>
          ))}
        </div>

        {/* Add new category */}
        <div className="flex gap-2">
          <input
            type="text"
            value={newCategory}
            onChange={e => setNewCategory(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && addCategory()}
            placeholder="New category name..."
            className="flex-1 rounded-lg bg-slate-700 border border-slate-600 px-3 py-2 text-sm text-white placeholder-slate-500"
          />
          <button
            onClick={addCategory}
            disabled={!newCategory.trim() || categories.includes(newCategory.trim())}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed px-3 py-2 text-sm font-medium text-white transition-colors"
          >
            <Plus size={14} /> Add
          </button>
        </div>
      </div>

      {/* Data Management */}
      <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Data Management</h2>
        <p className="text-xs text-slate-500">
          All data is stored locally in your browser's localStorage — nothing is sent to any server.
          Clearing is permanent and cannot be undone.
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          {clearItems.map(item => (
            <div key={item.type}>
              {confirmClear === item.type ? (
                <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 space-y-2">
                  <p className="text-xs text-rose-300 flex items-center gap-1.5">
                    <AlertTriangle size={12} /> Are you sure? This cannot be undone.
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setConfirmClear(null)}
                      className="flex-1 rounded-lg py-1.5 text-xs bg-slate-700 text-slate-300 hover:bg-slate-600 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => clearData(item.type)}
                      className="flex-1 rounded-lg py-1.5 text-xs bg-rose-600 text-white hover:bg-rose-500 transition-colors"
                    >
                      Confirm
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmClear(item.type)}
                  className={`w-full flex items-center justify-between rounded-xl border px-4 py-3 text-sm transition-colors ${
                    item.type === 'all'
                      ? 'border-rose-700/40 bg-rose-950/20 text-rose-400 hover:bg-rose-950/40'
                      : 'border-slate-700 bg-slate-700/30 text-slate-300 hover:bg-slate-700/60'
                  }`}
                >
                  <span className="flex items-center gap-2"><Trash2 size={14} /> {item.label}</span>
                  <span className="text-xs text-slate-500">{item.count} items</span>
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Stats */}
      <div className="rounded-2xl bg-slate-800/60 border border-slate-700/50 p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Storage</h2>
        <div className="grid grid-cols-3 gap-4 text-center">
          <div>
            <div className="text-2xl font-bold text-white">{data.transactions.length}</div>
            <div className="text-xs text-slate-400 mt-0.5">Transactions</div>
          </div>
          <div>
            <div className="text-2xl font-bold text-white">{data.bills.length}</div>
            <div className="text-xs text-slate-400 mt-0.5">Bills</div>
          </div>
          <div>
            <div className="text-2xl font-bold text-white">{data.debts.length}</div>
            <div className="text-xs text-slate-400 mt-0.5">Debts</div>
          </div>
        </div>
        <p className="text-xs text-slate-600">
          Stored in <code className="bg-slate-700 px-1 rounded text-slate-400">localStorage</code> — data persists across page refreshes.
          Use Import / Export to backup or restore.
        </p>
      </div>
    </div>
  );
}
