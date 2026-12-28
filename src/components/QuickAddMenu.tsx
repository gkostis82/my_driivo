import { X } from 'lucide-react';
import {
  ENTRY_VISUAL_META,
  EXTRA_QUICK_META,
  type ActiveEntryFormType,
  type EntryVisualMeta,
} from '../lib/entryMeta';
import { useAppStore } from '../store/useAppStore';

interface QuickOption extends EntryVisualMeta {
  enabled: boolean;
}

const OPTIONS: QuickOption[] = [
  { ...ENTRY_VISUAL_META.refuel, enabled: true },
  { ...ENTRY_VISUAL_META.expense, enabled: true },
  { ...ENTRY_VISUAL_META.income, enabled: true },
  { ...ENTRY_VISUAL_META.service, enabled: true },
  { ...ENTRY_VISUAL_META.trip, enabled: true },
  { ...ENTRY_VISUAL_META.odometer, label: 'Καταγραφή χιλιομετρητή', enabled: true },
  { ...EXTRA_QUICK_META.checklist, enabled: false },
  { ...EXTRA_QUICK_META.reminder, enabled: true },
];

export function QuickAddMenu() {
  const {
    quickAddOpen,
    setQuickAddOpen,
    openNewRefuel,
    openNewEntry,
    openNewReminder,
    showToast,
  } = useAppStore();

  if (!quickAddOpen) return null;

  const handleSelect = (opt: QuickOption) => {
    if (opt.key === 'refuel') {
      openNewRefuel();
      return;
    }
    if (opt.key === 'reminder') {
      openNewReminder();
      return;
    }
    if (
      opt.key === 'expense' ||
      opt.key === 'service' ||
      opt.key === 'income' ||
      opt.key === 'trip' ||
      opt.key === 'odometer'
    ) {
      openNewEntry(opt.key as ActiveEntryFormType);
      return;
    }
    setQuickAddOpen(false);
    showToast(`Η επιλογή «${opt.label}» θα ενεργοποιηθεί σε επόμενη αναβάθμιση.`, 'info');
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
                  opt.enabled
                    ? 'border-subtle bg-elevated hover:border-strong hover:bg-card shadow-xs'
                    : 'border-subtle bg-elevated/60 opacity-65'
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
                    {opt.enabled ? opt.description : 'Προσεχώς'}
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
