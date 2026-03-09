import type { RawTransaction } from '../components/BankSmartAnalysis';

// QIF date formats: M/D/YY, M/D/YYYY, MM/DD/YYYY, DD/MM/YYYY, DD-MM-YYYY
// UK banks often export DD/MM/YYYY; US format is M/D/YY — we try both
function parseQifDate(raw: string): string {
  // Try DD/MM/YYYY or DD-MM-YYYY first (UK)
  const ukMatch = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (ukMatch) {
    const [, d, m, y] = ukMatch;
    const year = y.length === 2 ? `20${y}` : y;
    const date = new Date(`${year}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`);
    if (!isNaN(date.getTime())) return date.toISOString().slice(0, 10);
  }
  // Try M/D/YY (US QIF default)
  const usMatch = raw.replace(/'/g, '/').match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (usMatch) {
    const [, m, d, y] = usMatch;
    const year = y.length === 2 ? `20${y}` : y;
    const date = new Date(`${year}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`);
    if (!isNaN(date.getTime())) return date.toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

export function parseQif(text: string, source: string): { transactions: RawTransaction[]; warnings: string[] } {
  const transactions: RawTransaction[] = [];
  const warnings: string[] = [];

  // Split into records on ^ (end-of-entry marker)
  const records = text.split(/\^/);

  for (const record of records) {
    const lines = record.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    // Skip header lines like !Type:Bank
    if (lines[0].startsWith('!')) continue;

    let date = '';
    let amount = 0;
    let payee = '';
    let memo = '';
    let category = '';

    for (const line of lines) {
      const code = line[0];
      const value = line.slice(1).trim();
      switch (code) {
        case 'D': date    = parseQifDate(value); break;
        case 'T': amount  = parseFloat(value.replace(/,/g, '')); break;
        case 'U': if (!amount) amount = parseFloat(value.replace(/,/g, '')); break; // alternate amount field
        case 'P': payee   = value; break;
        case 'M': memo    = value; break;
        case 'L': category = value.replace(/^[[\]]/, ''); break; // strip [] from category
      }
    }

    if (!date || isNaN(amount) || (!payee && !memo)) continue;

    const description = payee || memo;
    transactions.push({
      date,
      description,
      amount: Math.abs(amount),
      type: amount >= 0 ? 'income' : 'expense',
      category: category || (amount >= 0 ? 'Other Income' : 'Other'),
      tags: [],
      source,
    });
  }

  if (transactions.length === 0) {
    warnings.push('No transactions found in QIF file. Make sure the file contains D (date), T (amount) and P (payee) fields.');
  }

  return { transactions, warnings };
}
