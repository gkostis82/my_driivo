import {
  Car,
  ChevronRight,
  Cloud,
  Database,
  Download,
  FolderCog,
  Monitor,
  Moon,
  Sun,
  Trash2,
} from 'lucide-react';
import type { SyncConfig, ThemeMode, Vehicle } from '../types/models';
import { updateThemeSetting } from '../db/operations';
import { clearDemoEntries } from '../db/seed';
import { formatDateTime, formatKm } from '../lib/format';
import { useAppStore } from '../store/useAppStore';

interface MorePageProps {
  activeVehicle: Vehicle | null;
  syncConfig: SyncConfig;
  pendingCount: number;
  hasDemoData: boolean;
}

const THEME_OPTIONS: Array<{ mode: ThemeMode; label: string; icon: typeof Sun }> = [
  { mode: 'light', label: 'Φωτεινό', icon: Sun },
  { mode: 'dark', label: 'Σκοτεινό', icon: Moon },
  { mode: 'system', label: 'Σύστημα', icon: Monitor },
];

export function MorePage({
  activeVehicle,
  syncConfig,
  pendingCount,
  hasDemoData,
}: MorePageProps) {
  const {
    theme,
    setTheme,
    setVehiclePickerOpen,
    setSyncSheetOpen,
    setExportSheetOpen,
    showToast,
  } = useAppStore();

  const handleThemeChange = async (mode: ThemeMode) => {
    setTheme(mode);
    await updateThemeSetting(mode);
  };

  const handleClearDemo = async () => {
    if (!window.confirm('Να διαγραφούν όλα τα δοκιμαστικά (demo) δεδομένα;')) return;
    const count = await clearDemoEntries();
    showToast(`Διαγράφηκαν ${count} demo καταχωρήσεις.`, 'info');
  };

  return (
    <div className="max-w-3xl mx-auto px-3.5 sm:px-5 pt-4 pb-28 lg:pb-12 space-y-5">
      <div>
        <h1 className="text-xl font-bold text-primary">Περισσότερα & Ρυθμίσεις</h1>
        <p className="text-xs text-muted mt-0.5">
          Εμφάνιση, αποθήκευση, συγχρονισμός & αντίγραφα ασφαλείας
        </p>
      </div>

      {/* Theme Mode Selector */}
      <section className="bg-card rounded-2xl border border-subtle p-4 space-y-3">
        <div>
          <h2 className="text-sm font-bold text-primary">Θέμα εμφάνισης</h2>
          <p className="text-xs text-muted mt-0.5">
            Επιλέξτε Light Mode (πετρόλ), Dark Mode ή αυτόματη ρύθμιση συστήματος
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {THEME_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = theme === opt.mode;
            return (
              <button
                key={opt.mode}
                type="button"
                onClick={() => handleThemeChange(opt.mode)}
                className={`flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-xl border text-xs font-semibold transition-all ${
                  active
                    ? 'border-[#006978] dark:border-[#4dd0e1] bg-petrol-soft text-[#006978] dark:text-[#4dd0e1]'
                    : 'border-subtle bg-elevated text-secondary hover:text-primary'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Storage & Tools */}
      <section className="bg-card rounded-2xl border border-subtle divide-y divide-[var(--border-subtle)] overflow-hidden">
        <button
          type="button"
          onClick={() => setVehiclePickerOpen(true)}
          className="w-full flex items-center justify-between gap-3 p-4 hover:bg-elevated text-left transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-petrol-soft text-[#006978] dark:text-[#4dd0e1] flex items-center justify-center shrink-0">
              <Car className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-primary">Ενεργό όχημα</div>
              <div className="text-xs text-muted truncate">
                {activeVehicle
                  ? `${activeVehicle.name} • ${activeVehicle.brand} ${activeVehicle.model} • ${formatKm(activeVehicle.currentOdometerKm)}`
                  : 'Δεν έχει επιλεγεί όχημα'}
              </div>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-muted shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setSyncSheetOpen(true)}
          className="w-full flex items-center justify-between gap-3 p-4 hover:bg-elevated text-left transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-primary">
                Συγχρονισμός Google Sheets
              </div>
              <div className="text-xs text-muted truncate">
                {syncConfig.provider === 'google_sheets' && syncConfig.scriptUrl
                  ? syncConfig.lastSyncAt
                    ? `Συνδεδεμένο • ${formatDateTime(syncConfig.lastSyncAt)}`
                    : `Συνδεδεμένο • ${pendingCount} εκκρεμή`
                  : 'Μόνο τοπικά (IndexedDB) — πατήστε για σύνδεση'}
              </div>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-muted shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setExportSheetOpen(true)}
          className="w-full flex items-center justify-between gap-3 p-4 hover:bg-elevated text-left transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-500/15 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
              <Download className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-primary">Εξαγωγή Backup (JSON / CSV)</div>
              <div className="text-xs text-muted truncate">
                Κατεβάστε αντίγραφο ασφαλείας των δεδομένων σας
              </div>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-muted shrink-0" />
        </button>

        {hasDemoData && (
          <button
            type="button"
            onClick={handleClearDemo}
            className="w-full flex items-center justify-between gap-3 p-4 hover:bg-red-500/5 text-left transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-primary">Εκκαθάριση demo δεδομένων</div>
                <div className="text-xs text-muted truncate">
                  Αφαιρεί τα παραδείγματα ανεφοδιασμών & υπενθυμίσεων
                </div>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-muted shrink-0" />
          </button>
        )}
      </section>

      {/* Upcoming Phase 3 Features */}
      <section className="space-y-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted px-1">
          Έρχονται στη Φάση 3
        </h2>
        <div className="bg-card rounded-2xl border border-subtle divide-y divide-[var(--border-subtle)] opacity-80">
          {[
            { icon: Car, title: 'Πολλαπλά οχήματα', desc: 'Προσθήκη, αρχειοθέτηση & σύγκριση στόλου' },
            { icon: FolderCog, title: 'Προσαρμόσιμοι κατάλογοι', desc: 'Καύσιμα, βενζινάδικα, συνεργεία, κατηγορίες, πληρωμές' },
            { icon: Database, title: 'Import JSON & Drivvo CSV', desc: 'Αυτόματη εισαγωγή παλιού ιστορικού από Drivvo' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="flex items-center justify-between gap-3 p-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-elevated text-muted flex items-center justify-center shrink-0">
                    <Icon className="w-[18px] h-[18px]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-secondary truncate">{item.title}</div>
                    <div className="text-xs text-muted truncate">{item.desc}</div>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-elevated border border-subtle text-muted shrink-0">
                  Φάση 3
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <div className="text-center text-[11px] text-muted pt-2">
        my_driivo • Φάση 1 (MVP) • Χωρίς διαφημίσεις • Offline-first PWA
      </div>
    </div>
  );
}
