import { useNavigate } from 'react-router-dom';
import {
  Car,
  ChevronRight,
  Cloud,
  Download,
  FolderCog,
  Monitor,
  Moon,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import type { SyncConfig, ThemeMode, Vehicle } from '../types/models';
import { updateThemeSetting } from '../db/operations';
import { formatDateTime, formatKm } from '../lib/format';
import { useAppStore } from '../store/useAppStore';

interface MorePageProps {
  activeVehicle: Vehicle | null;
  activeVehicleCount: number;
  archivedVehicleCount: number;
  syncConfig: SyncConfig;
  pendingCount: number;
  demoTotalCount: number;
}

const THEME_OPTIONS: Array<{ mode: ThemeMode; label: string; icon: typeof Sun }> = [
  { mode: 'light', label: 'Φωτεινό', icon: Sun },
  { mode: 'dark', label: 'Σκοτεινό', icon: Moon },
  { mode: 'system', label: 'Σύστημα', icon: Monitor },
];

export function MorePage({
  activeVehicle,
  activeVehicleCount,
  archivedVehicleCount,
  syncConfig,
  pendingCount,
  demoTotalCount,
}: MorePageProps) {
  const navigate = useNavigate();
  const {
    theme,
    setTheme,
    setSyncSheetOpen,
    setExportSheetOpen,
    setImportSheetOpen,
    setDemoCleanupOpen,
  } = useAppStore();

  const handleThemeChange = async (mode: ThemeMode) => {
    setTheme(mode);
    await updateThemeSetting(mode);
  };

  return (
    <div className="max-w-3xl mx-auto px-3.5 sm:px-5 pt-4 pb-28 lg:pb-12 space-y-5">
      <div>
        <h1 className="text-xl font-bold text-primary">Περισσότερα & Ρυθμίσεις</h1>
        <p className="text-xs text-muted mt-0.5">
          Οχήματα, κατάλογοι, εμφάνιση, συγχρονισμός & διαχείριση δεδομένων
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

      {/* Vehicles & Catalogs Management */}
      <section className="space-y-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted px-1">
          Οχήματα & Κατάλογοι
        </h2>
        <div className="bg-card rounded-2xl border border-subtle divide-y divide-[var(--border-subtle)] overflow-hidden">
          <button
            type="button"
            onClick={() => navigate('/vehicles')}
            className="w-full flex items-center justify-between gap-3 p-4 hover:bg-elevated text-left transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-petrol-soft text-[#006978] dark:text-[#4dd0e1] flex items-center justify-center shrink-0">
                <Car className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold text-primary">
                    Πολλαπλά οχήματα
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-petrol-soft text-[#006978] dark:text-[#4dd0e1]">
                    {activeVehicleCount}{' '}
                    {activeVehicleCount === 1 ? 'ενεργό' : 'ενεργά'}
                    {archivedVehicleCount > 0 ? ` • ${archivedVehicleCount} αρχ.` : ''}
                  </span>
                </div>
                <div className="text-xs text-muted truncate mt-0.5">
                  {activeVehicle
                    ? `Ενεργό: ${activeVehicle.name} • ${formatKm(activeVehicle.currentOdometerKm)} • Σύγκριση στόλου`
                    : 'Προσθήκη, αρχειοθέτηση & σύγκριση στόλου'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-muted shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => navigate('/catalogs')}
            className="w-full flex items-center justify-between gap-3 p-4 hover:bg-elevated text-left transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#5E35B1]/15 text-[#5E35B1] dark:text-[#b39ddb] flex items-center justify-center shrink-0">
                <FolderCog className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-primary">
                  Προσαρμόσιμοι κατάλογοι
                </div>
                <div className="text-xs text-muted truncate mt-0.5">
                  Καύσιμα, βενζινάδικα, συνεργεία, επισκευές, δαπάνες, έσοδα & πληρωμές
                </div>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-muted shrink-0" />
          </button>
        </div>
      </section>

      {/* Data Management & Maintenance Tools */}
      <section className="space-y-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted px-1">
          Διαχείριση Δεδομένων
        </h2>
        <div className="bg-card rounded-2xl border border-subtle divide-y divide-[var(--border-subtle)] overflow-hidden">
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
            onClick={() => setImportSheetOpen(true)}
            className="w-full flex items-center justify-between gap-3 p-4 hover:bg-elevated text-left transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#F57C00]/15 text-[#F57C00] dark:text-[#ffb74d] flex items-center justify-center shrink-0">
                <Upload className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-primary">
                  Εισαγωγή δεδομένων (JSON / Drivvo CSV)
                </div>
                <div className="text-xs text-muted truncate">
                  Εισαγάγετε παλιό ιστορικό με προεπισκόπηση & αποφυγή διπλοεγγραφών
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
                <div className="text-sm font-semibold text-primary">
                  Εξαγωγή Backup (JSON / CSV)
                </div>
                <div className="text-xs text-muted truncate">
                  Κατεβάστε αντίγραφο ασφαλείας των δεδομένων σας
                </div>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-muted shrink-0" />
          </button>

          {demoTotalCount > 0 && (
            <button
              type="button"
              onClick={() => setDemoCleanupOpen(true)}
              className="w-full flex items-center justify-between gap-3 p-4 hover:bg-red-500/5 text-left transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-primary">
                      Εκκαθάριση Demo Δεδομένων
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-200">
                      {demoTotalCount} demo
                    </span>
                  </div>
                  <div className="text-xs text-muted truncate mt-0.5">
                    Αφαιρεί δοκιμαστικά οχήματα, ανεφοδιασμούς, δαπάνες & υπενθυμίσεις
                  </div>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-muted shrink-0" />
            </button>
          )}
        </div>
      </section>

      <div className="text-center text-[11px] text-muted pt-2">
        my_driivo • Φάση 3 • Χωρίς διαφημίσεις • Offline-first PWA
      </div>
    </div>
  );
}
