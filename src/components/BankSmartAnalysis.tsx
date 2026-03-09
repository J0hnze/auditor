import { useState, useMemo } from 'react';
import { RefreshCw, ShoppingBag, ChevronDown, ChevronRight } from 'lucide-react';
import type { Person, AppSettings } from '../store';
import { TAGS, PEOPLE, personLabel } from '../store';
import TagBadge from './TagBadge';

export interface RawTransaction {
  date: string;
  description: string;
  amount: number;
  type: 'income' | 'expense';
  category: string;
  person?: Person;
  tags?: string[];
  source: string;
}

export interface MerchantGroup {
  key: string;
  displayName: string;
  transactions: RawTransaction[];
  isRecurring: boolean;
  included: boolean;
  tags: string[];
  category: string;
  person: Person;
}

// ─── Keyword → suggested tag ─────────────────────────────────────────────────
const KEYWORD_TAGS: { patterns: RegExp; tag: string }[] = [
  { patterns: /netflix|spotify|disney|apple\s?tv|amazon\s?prime|youtube\s?premium|sky\s?go|now\s?tv|paramount|hulu|tidal|deezer|audible|adobe|microsoft\s?365|office\s?365|dropbox|icloud|google\s?one|puregym|gym|david\s?lloyd|virgin\s?active/i, tag: 'subscription' },
  { patterns: /tesco|asda|sainsbury|morrisons|aldi|lidl|waitrose|co-?op|marks\s?&\s?spencer|m&s\s?food|iceland|farmfoods|ocado|hello\s?fresh/i, tag: 'food & drink' },
  { patterns: /starbucks|costa|caff[eè]\s?nero|pret|greggs|itsu|nando|kfc|mcdonald|burger\s?king|subway|domino|pizza|five\s?guys|wagamama|wetherspoon/i, tag: 'food & drink' },
  { patterns: /coffee|cafe|bakery|boulangerie/i, tag: 'coffee' },
  { patterns: /shell|bp|texaco|esso|moto|roadchef|welcome\s?break|fuel|petrol|diesel/i, tag: 'fuel' },
  { patterns: /octopus|british\s?gas|eon|sse|bulb|edf|npower|southern\s?electric|scottish\s?power|water|severn\s?trent|thames\s?water|anglian\s?water/i, tag: 'essential' },
  { patterns: /council\s?tax|rates|hmrc|tax/i, tag: 'essential' },
  { patterns: /mortgage|rent|landlord/i, tag: 'essential' },
  { patterns: /amazon|ebay|etsy|very|next|argos|currys|john\s?lewis|asos|boohoo|primark|h&m|zara|shein/i, tag: 'clothing' },
  { patterns: /trainline|national\s?rail|southern\s?rail|avanti|gwr|tfl|tube|oyster|stagecoach|arriva|first\s?bus|uber|addison\s?lee|bolt/i, tag: 'transport' },
  { patterns: /cinema|odeon|vue|cineworld|theater|theatre|ticketmaster|eventbrite|gig|concert|sport|golf/i, tag: 'entertainment' },
  { patterns: /savings|monzo\s?pot|isa|premium\s?bond|vanguard|hargreaves|nutmeg|wealthify/i, tag: 'savings' },
  { patterns: /hotel|airbnb|booking\.com|expedia|holiday|flight|ryanair|easyjet|ba\.|british\s?airways|tui/i, tag: 'luxury' },
];

function suggestTag(name: string): string {
  for (const { patterns, tag } of KEYWORD_TAGS) {
    if (patterns.test(name)) return tag;
  }
  return '';
}

function normaliseName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b\d{4,}\b/g, '')
    .replace(/\d{2}\/\d{2}/g, '')
    .replace(/\b(dd|so|bacs|faster\s?payment|payment|purchase|contactless|visa|debit|credit|pos|ref|no|gb)\b/gi, '')
    .replace(/[^a-z\s&']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
}

function detectRecurring(txs: RawTransaction[]): boolean {
  if (txs.length < 2) return false;
  const months = new Set(txs.map(t => t.date.slice(0, 7)));
  return months.size >= 2 || txs.length >= 3;
}

function fmt(n: number) {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(n);
}

interface Props {
  transactions: RawTransaction[];
  defaultPerson: Person;
  settings: AppSettings;
  onConfirm: (groups: MerchantGroup[]) => void;
}

export default function BankSmartAnalysis({ transactions, defaultPerson, settings, onConfirm }: Props) {
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());

  const initialGroups = useMemo<MerchantGroup[]>(() => {
    const map = new Map<string, RawTransaction[]>();
    for (const t of transactions) {
      const key = normaliseName(t.description);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(t);
    }

    return Array.from(map.entries())
      .map(([key, txs]) => {
        const freq = new Map<string, number>();
        txs.forEach(t => freq.set(t.description, (freq.get(t.description) ?? 0) + 1));
        const displayName = [...freq.entries()].sort((a, b) => b[1] - a[1])[0][0];
        const suggested = suggestTag(displayName) || suggestTag(key);
        const isRecurring = detectRecurring(txs);

        return {
          key,
          displayName,
          transactions: txs,
          isRecurring,
          included: true,
          tags: [
            ...(isRecurring ? ['recurring'] : []),
            ...(suggested ? [suggested] : []),
          ].filter((v, i, a) => a.indexOf(v) === i),
          category: txs[0].category,
          person: defaultPerson,
        } as MerchantGroup;
      })
      .sort((a, b) => {
        if (a.isRecurring !== b.isRecurring) return a.isRecurring ? -1 : 1;
        const totalA = a.transactions.reduce((s, t) => s + t.amount, 0);
        const totalB = b.transactions.reduce((s, t) => s + t.amount, 0);
        return totalB - totalA;
      });
  }, [transactions, defaultPerson]);

  const [groups, setGroups] = useState<MerchantGroup[]>(initialGroups);

  function updateGroup(key: string, patch: Partial<MerchantGroup>) {
    setGroups(gs => gs.map(g => g.key === key ? { ...g, ...patch } : g));
  }

  function addTag(key: string, tag: string) {
    const g = groups.find(g => g.key === key);
    if (!g || g.tags.includes(tag)) return;
    updateGroup(key, { tags: [...g.tags, tag] });
  }

  function removeTag(key: string, tag: string) {
    const g = groups.find(g => g.key === key);
    if (!g) return;
    updateGroup(key, { tags: g.tags.filter(t => t !== tag) });
  }

  function toggleExpand(key: string) {
    setExpandedKeys(s => {
      const next = new Set(s);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  const recurring = groups.filter(g => g.isRecurring);
  const oneOff    = groups.filter(g => !g.isRecurring);

  const recurringTotal  = recurring.filter(g => g.included).reduce((s, g) => s + g.transactions.reduce((ss, t) => ss + t.amount, 0), 0);
  const oneOffTotal     = oneOff.filter(g => g.included).reduce((s, g) => s + g.transactions.reduce((ss, t) => ss + t.amount, 0), 0);
  const includedCount   = groups.filter(g => g.included).reduce((s, g) => s + g.transactions.length, 0);

  return (
    <div className="space-y-4">
      {/* Summary bar */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl bg-blue-500/10 border border-blue-500/20 p-3 text-center">
          <div className="text-lg font-bold text-blue-300">{recurring.length}</div>
          <div className="text-xs text-slate-400">Recurring merchants</div>
          <div className="text-xs text-blue-400 mt-0.5">{fmt(recurringTotal)} total</div>
        </div>
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 p-3 text-center">
          <div className="text-lg font-bold text-amber-300">{oneOff.length}</div>
          <div className="text-xs text-slate-400">One-off merchants</div>
          <div className="text-xs text-amber-400 mt-0.5">{fmt(oneOffTotal)} total</div>
        </div>
        <div className="rounded-xl bg-slate-700/40 border border-slate-700 p-3 text-center">
          <div className="text-lg font-bold text-white">{includedCount}</div>
          <div className="text-xs text-slate-400">Transactions to import</div>
          <div className="text-xs text-slate-400 mt-0.5">{fmt(recurringTotal + oneOffTotal)} total</div>
        </div>
      </div>

      <p className="text-xs text-slate-500">
        Review the detected merchants below. Add tags, change categories and people, or uncheck any you don't want to import.
      </p>

      <Section
        label="Recurring / Subscriptions"
        icon={<RefreshCw size={14} />}
        color="text-blue-400"
        count={recurring.length}
        groups={recurring}
        settings={settings}
        expandedKeys={expandedKeys}
        onToggleExpand={toggleExpand}
        onUpdateGroup={updateGroup}
        onAddTag={addTag}
        onRemoveTag={removeTag}
      />

      <Section
        label="One-off / Variable"
        icon={<ShoppingBag size={14} />}
        color="text-amber-400"
        count={oneOff.length}
        groups={oneOff}
        settings={settings}
        expandedKeys={expandedKeys}
        onToggleExpand={toggleExpand}
        onUpdateGroup={updateGroup}
        onAddTag={addTag}
        onRemoveTag={removeTag}
      />

      <button
        onClick={() => onConfirm(groups)}
        className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-500 px-5 py-3 text-sm font-medium text-white transition-colors"
      >
        Continue with {includedCount} transactions →
      </button>
    </div>
  );
}

// ─── Section ─────────────────────────────────────────────────────────────────

interface SectionProps {
  label: string;
  icon: React.ReactNode;
  color: string;
  count: number;
  groups: MerchantGroup[];
  settings: AppSettings;
  expandedKeys: Set<string>;
  onToggleExpand: (key: string) => void;
  onUpdateGroup: (key: string, patch: Partial<MerchantGroup>) => void;
  onAddTag: (key: string, tag: string) => void;
  onRemoveTag: (key: string, tag: string) => void;
}

function Section({ label, icon, color, count, groups, settings, expandedKeys, onToggleExpand, onUpdateGroup, onAddTag, onRemoveTag }: SectionProps) {
  if (groups.length === 0) return null;
  return (
    <div className="rounded-2xl border border-slate-700/50 overflow-hidden">
      <div className={`flex items-center gap-2 px-4 py-2.5 bg-slate-700/30 border-b border-slate-700/50 text-sm font-semibold ${color}`}>
        {icon} {label}
        <span className="ml-auto text-xs font-normal text-slate-400">{count} merchants</span>
      </div>
      <div className="divide-y divide-slate-700/30">
        {groups.map(g => (
          <GroupRow
            key={g.key}
            group={g}
            settings={settings}
            expanded={expandedKeys.has(g.key)}
            onToggleExpand={() => onToggleExpand(g.key)}
            onUpdate={patch => onUpdateGroup(g.key, patch)}
            onAddTag={tag => onAddTag(g.key, tag)}
            onRemoveTag={tag => onRemoveTag(g.key, tag)}
          />
        ))}
      </div>
    </div>
  );
}

// ─── GroupRow ─────────────────────────────────────────────────────────────────

interface GroupRowProps {
  group: MerchantGroup;
  settings: AppSettings;
  expanded: boolean;
  onToggleExpand: () => void;
  onUpdate: (patch: Partial<MerchantGroup>) => void;
  onAddTag: (tag: string) => void;
  onRemoveTag: (tag: string) => void;
}

function GroupRow({ group, settings, expanded, onToggleExpand, onUpdate, onAddTag, onRemoveTag }: GroupRowProps) {
  const total = group.transactions.reduce((s, t) => s + t.amount, 0);
  const [showTagMenu, setShowTagMenu] = useState(false);
  const availableTags = TAGS.map(t => t.label).filter(t => !group.tags.includes(t));

  return (
    <div className={`${!group.included ? 'opacity-40' : ''}`}>
      <div className="flex items-center gap-3 px-4 py-3">
        <input
          type="checkbox"
          checked={group.included}
          onChange={e => onUpdate({ included: e.target.checked })}
          className="w-4 h-4 rounded accent-indigo-500 shrink-0 cursor-pointer"
        />

        <button
          onClick={onToggleExpand}
          className="flex items-center gap-1.5 text-sm font-medium text-white min-w-0 flex-1 text-left"
        >
          {expanded ? <ChevronDown size={14} className="text-slate-400 shrink-0" /> : <ChevronRight size={14} className="text-slate-400 shrink-0" />}
          <span className="truncate">{group.displayName}</span>
        </button>

        <div className="flex items-center gap-1 flex-wrap min-w-0">
          {group.tags.map(t => (
            <TagBadge key={t} tag={t} onRemove={() => onRemoveTag(t)} />
          ))}
          <div className="relative">
            <button
              onClick={() => setShowTagMenu(v => !v)}
              className="rounded-full bg-slate-700 hover:bg-slate-600 text-slate-400 hover:text-white px-2 py-0.5 text-xs transition-colors"
            >
              + tag
            </button>
            {showTagMenu && (
              <div className="absolute z-20 top-full left-0 mt-1 w-44 rounded-xl bg-slate-800 border border-slate-700 shadow-xl py-1 max-h-52 overflow-y-auto">
                {availableTags.map(t => (
                  <button
                    key={t}
                    onClick={() => { onAddTag(t); setShowTagMenu(false); }}
                    className="w-full text-left px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-700 transition-colors"
                  >
                    <TagBadge tag={t} />
                  </button>
                ))}
                {availableTags.length === 0 && (
                  <p className="px-3 py-2 text-xs text-slate-500">All tags applied</p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Person selector with display names */}
        <select
          value={group.person}
          onChange={e => onUpdate({ person: e.target.value as Person })}
          className="rounded-lg bg-slate-700 border border-slate-600 text-xs px-2 py-1 text-slate-200 shrink-0"
        >
          {PEOPLE.map(p => (
            <option key={p} value={p}>{personLabel(p, settings)}</option>
          ))}
        </select>

        <div className="text-right shrink-0 text-xs text-slate-400 w-24">
          <div className="font-mono text-white">{fmt(total)}</div>
          <div>{group.transactions.length}× transaction{group.transactions.length !== 1 ? 's' : ''}</div>
        </div>
      </div>

      {expanded && (
        <div className="bg-slate-900/40 border-t border-slate-700/30 px-4 py-2 space-y-1">
          {group.transactions.map((t, i) => (
            <div key={i} className="flex items-center justify-between text-xs text-slate-400 py-0.5">
              <span className="text-slate-500">{new Date(t.date).toLocaleDateString('en-GB')}</span>
              <span className="flex-1 px-3 truncate text-slate-300">{t.description}</span>
              <span className={`font-mono ${t.type === 'income' ? 'text-emerald-400' : 'text-rose-400'}`}>
                {t.type === 'income' ? '+' : '-'}{fmt(t.amount)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
