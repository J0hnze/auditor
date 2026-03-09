import { useState, useEffect } from 'react';
import { LayoutDashboard, ArrowLeftRight, Receipt, CreditCard, Calculator, PoundSterling, Upload, Settings as SettingsIcon } from 'lucide-react';
import type { AppData } from './store';
import { loadData, saveData } from './store';
import Overview from './components/Overview';
import Transactions from './components/Transactions';
import Bills from './components/Bills';
import Debts from './components/Debts';
import Tax from './components/Tax';
import Import from './components/Import';
import Settings from './components/Settings';

type Tab = 'overview' | 'transactions' | 'bills' | 'debts' | 'tax' | 'import' | 'settings';

const TABS: { id: Tab; label: string; icon: React.ReactNode; subtitle: string }[] = [
  { id: 'overview',      label: 'Overview',        icon: <LayoutDashboard size={16} />, subtitle: 'Your financial snapshot' },
  { id: 'transactions',  label: 'Transactions',    icon: <ArrowLeftRight size={16} />,  subtitle: 'Track all income and expenses' },
  { id: 'bills',         label: 'Bills',           icon: <Receipt size={16} />,         subtitle: 'Manage recurring bills' },
  { id: 'debts',         label: 'Debts',           icon: <CreditCard size={16} />,      subtitle: 'Outstanding debts and finance deals' },
  { id: 'tax',           label: 'Tax',             icon: <Calculator size={16} />,      subtitle: 'Tax calculations and year-end summary' },
  { id: 'import',        label: 'Import / Export', icon: <Upload size={16} />,          subtitle: 'Import bank statements and export backups' },
  { id: 'settings',      label: 'Settings',        icon: <SettingsIcon size={16} />,    subtitle: 'Configure names and manage data' },
];

export default function App() {
  const [tab, setTab] = useState<Tab>('overview');
  const [data, setData] = useState<AppData>(loadData);

  useEffect(() => {
    saveData(data);
  }, [data]);

  const activeTab = TABS.find(t => t.id === tab)!;

  return (
    <div className="min-h-screen bg-slate-900 text-slate-200">
      <div className="flex min-h-screen">
        {/* Sidebar */}
        <aside className="w-56 shrink-0 bg-slate-950 border-r border-slate-800 flex flex-col">
          {/* Logo */}
          <div className="flex items-center gap-2.5 px-5 py-5 border-b border-slate-800">
            <div className="rounded-xl bg-indigo-600 p-2">
              <PoundSterling size={18} className="text-white" />
            </div>
            <div>
              <div className="font-bold text-white text-sm leading-tight">Auditor</div>
              <div className="text-xs text-slate-500">Finance Tracker</div>
            </div>
          </div>

          {/* Nav */}
          <nav className="flex-1 px-3 py-4 space-y-1">
            {TABS.map(t => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  tab === t.id
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </nav>

          <div className="px-4 py-4 border-t border-slate-800 text-xs text-slate-600">
            All data stored locally
          </div>
        </aside>

        {/* Main content */}
        <main className="flex-1 overflow-auto">
          <div className="max-w-5xl mx-auto px-6 py-7">
            <div className="mb-6">
              <h1 className="text-2xl font-bold text-white">{activeTab.label}</h1>
              <p className="text-sm text-slate-400 mt-0.5">{activeTab.subtitle}</p>
            </div>

            {tab === 'overview'     && <Overview     data={data} />}
            {tab === 'transactions' && <Transactions data={data} onChange={setData} />}
            {tab === 'bills'        && <Bills        data={data} settings={data.settings} onChange={setData} />}
            {tab === 'debts'        && <Debts        data={data} onChange={setData} />}
            {tab === 'tax'          && <Tax          data={data} onChange={setData} />}
            {tab === 'import'       && <Import       data={data} onChange={setData} />}
            {tab === 'settings'     && <Settings     data={data} onChange={setData} />}
          </div>
        </main>
      </div>
    </div>
  );
}
