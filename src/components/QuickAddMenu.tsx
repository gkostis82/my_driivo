import {
  BellPlus,
  CheckSquare,
  Fuel,
  Gauge,
  Receipt,
  Route,
  TrendingUp,
  Wrench,
  X,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

interface QuickOption {
  key: string;
  label: string;
  description: string;
  color: string;
  icon: typeof Fuel;
  phase: 1 | 2;
}

const OPTIONS: QuickOption[] = [
  {
    key: 'refuel',
    label: 'Ανεφοδιασμός',
    description: 'Καύσιμα, λίτρα & κατανάλωση',
    color: '#F57C00',
    icon: Fuel,
    phase: 1,
  },
  {
    key: 'expense',
    label: 'Δαπάνη',
    description: 'Διόδια, πάρκινγκ, ασφάλεια',
    color: '#E53935',
    icon: Receipt,
    phase: 2,
  },
  {
    key: 'income',
    label: 'Έσοδο',
    description: 'Επιστροφές, δρομολόγια, έσοδα',
    color: '#2E7D32',
    icon: TrendingUp,
    phase: 2,
  },
  {
    key: 'service',
    label: 'Επισκευή',
    description: 'Σέρβις, συνεργείο, ανταλλακτικά',
    color: '#6D4C41',
    icon: Wrench,
    phase: 2,
  },
  {
    key: 'trip',
    label: 'Διαδρομή',
    description: 'Αφετηρία, προορισμός, χλμ',
    color: '#1E88E5',
    icon: Route,
    phase: 2,
  },
  {
    key: 'odometer',
    label: 'Καταγραφή χιλιομετρητή',
    description: 'Γρήγορη ενημέρωση χιλιομέτρων',
    color: '#546E7A',
    icon: Gauge,
    phase: 2,
  },
  {
    key: 'checklist',
    label: 'Λίστα ελέγχου',
    description: 'Έλεγχος ταξιδιού ή συντήρησης',
    color: '#00897B',
    icon: CheckSquare,
    phase: 2,
  },
  {
    key: 'reminder',
    label: 'Υπενθύμιση',
    description: 'Ημερομηνία ή χιλιόμετρα',
    color: '#8E24AA',
    icon: BellPlus,
    phase: 2,
  },
];

export function QuickAddMenu() {
  const { quickAddOpen, setQuickAddOpen, openNewRefuel, showToast } = useAppStore();

  if (!quickAddOpen) return null;

  const handleSelect = (opt: QuickOption) => {
    if (opt.key === 'refuel') {
      openNewRefuel();
      return;
    }
    setQuickAddOpen(false);
    showToast(`Η επιλογή «${opt.label}» θα ενεργοποιηθεί στη Φάση 2.`, 'info');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/55 backdrop-blur-[2px] animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Νέα καταχώρηση"
      onClick={(e) => {
        if (e.target === e.currentTarget) setQuickAddOpen(false);
      }}
    >
      <div className="w-full md:max-w-lg bg-card rounded-t-3xl md:rounded-3xl p-5 safe-bottom shadow-2xl animate-sheet-up">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-bold text-primary">Νέα καταχώρηση</h2>
            <p className="text-xs text-muted mt-0.5">Επιλέξτε τύπο εγγραφής</p>
          </div>
          <button
            type="button"
            onClick={() => setQuickAddOpen(false)}
            aria-label="Κλείσιμο μενού"
            className="w-9 h-9 rounded-full flex items-center justify-center bg-elevated text-secondary hover:text-primary transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {OPTIONS.map((opt) => {
            const Icon = opt.icon;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => handleSelect(opt)}
                className={`relative flex items-center gap-3 p-3 rounded-2xl border text-left transition-all active:scale-[0.98] ${
                  opt.phase === 1
                    ? 'border-[#F57C00]/45 bg-[#F57C00]/10 dark:bg-[#F57C00]/15 ring-1 ring-[#F57C00]/25'
                    : 'border-subtle bg-elevated hover:border-strong opacity-85'
                }`}
              >
                <div
                  className="w-11 h-11 rounded-full flex items-center justify-center text-white shrink-0 shadow-sm"
                  style={{ backgroundColor: opt.color }}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold text-primary leading-tight">
                    {opt.label}
                  </div>
                  <div className="text-[11px] text-muted mt-0.5 truncate">
                    {opt.phase === 1 ? opt.description : 'Φάση 2'}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
