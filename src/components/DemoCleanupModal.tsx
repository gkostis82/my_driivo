import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRightLeft,
  Car,
  CheckCircle2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { FuelLog, GenericEntry, Reminder, Vehicle } from '../types/models';
import { clearAllDemoData, getDemoDataSummary } from '../db/seed';
import { runSyncNow } from '../sync/syncEngine';
import { useAppStore } from '../store/useAppStore';
import { SheetModal } from './SheetModal';

interface DemoCleanupModalProps {
  vehicles: Vehicle[];
  fuelLogs: FuelLog[];
  entries: GenericEntry[];
  reminders: Reminder[];
  autoSyncEnabled: boolean;
}

export function DemoCleanupModal({
  vehicles,
  fuelLogs,
  entries,
  reminders,
  autoSyncEnabled,
}: DemoCleanupModalProps) {
  const navigate = useNavigate();
  const {
    demoCleanupOpen,
    setDemoCleanupOpen,
    setActiveVehicleId,
    showToast,
    setIsSyncing,
  } = useAppStore();

  const [includeProtected, setIncludeProtected] = useState(false);
  const [cleaning, setCleaning] = useState(false);

  const summary = useMemo(
    () => getDemoDataSummary(vehicles, fuelLogs, entries, reminders),
    [vehicles, fuelLogs, entries, reminders]
  );

  const vehiclesCountToRemove = includeProtected
    ? summary.demoVehicles.length
    : summary.removableDemoVehicles.length;

  const totalActionItems = includeProtected
    ? summary.demoVehicles.length +
      summary.demoFuelLogs.length +
      summary.demoEntries.length +
      summary.demoReminders.length +
      summary.realRecordsOnDemoVehicles
    : summary.total;

  const handleConfirm = async () => {
    setCleaning(true);
    try {
      const res = await clearAllDemoData({
        includeProtectedDemoVehicles: includeProtected,
      });
      if (res.nextActiveVehicleId) {
        setActiveVehicleId(res.nextActiveVehicleId);
      }
      showToast(
        res.totalDeleted > 0
          ? `Αφαιρέθηκαν ${res.totalDeleted} demo εγγραφές.`
          : 'Καθαρίστηκε η σήμανση demo από τα υπάρχοντα οχήματα.',
        'info'
      );
      setIncludeProtected(false);
      setDemoCleanupOpen(false);

      if (autoSyncEnabled && navigator.onLine) {
        setIsSyncing(true);
        runSyncNow().finally(() => setIsSyncing(false));
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Σφάλμα κατά την εκκαθάριση demo δεδομένων.',
        'error'
      );
    } finally {
      setCleaning(false);
    }
  };

  return (
    <SheetModal
      open={demoCleanupOpen}
      onClose={() => {
        setIncludeProtected(false);
        setDemoCleanupOpen(false);
      }}
      title="Εκκαθάριση Demo Δεδομένων"
      subtitle="Ασφαλής αφαίρεση δοκιμαστικών εγγραφών με διατήρηση των πραγματικών σας δεδομένων"
      maxWidthClass="md:max-w-md"
      footer={
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setIncludeProtected(false);
              setDemoCleanupOpen(false);
            }}
            className="px-4 py-2.5 rounded-xl border border-subtle text-secondary font-semibold text-sm hover:bg-card"
          >
            Ακύρωση
          </button>
          <button
            type="button"
            disabled={cleaning || !summary.hasAnyDemo}
            onClick={handleConfirm}
            className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            <span>
              {cleaning
                ? 'Εκκαθάριση...'
                : totalActionItems > 0
                  ? `Αφαίρεση ${totalActionItems} στοιχείων`
                  : 'Αφαίρεση ετικέτας DEMO'}
            </span>
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="p-3.5 rounded-2xl bg-amber-500/12 border border-amber-500/25 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
          <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Θα γίνει ασφαλές soft-delete (ώστε να αφαιρεθούν και από το Google Sheets στον
            επόμενο συγχρονισμό) για τα δοκιμαστικά στοιχεία παρακάτω:
          </span>
        </div>

        {/* Breakdown Counts */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="p-3 rounded-xl bg-elevated border border-subtle">
            <div className="text-[11px] text-muted font-medium">Demo οχήματα</div>
            <div className="text-lg font-bold text-primary mt-0.5">
              {vehiclesCountToRemove}
              {!includeProtected && summary.protectedDemoVehicleIds.length > 0 && (
                <span className="text-[11px] font-medium text-muted ml-1">
                  ({summary.demoVehicles.length} συν.)
                </span>
              )}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-elevated border border-subtle">
            <div className="text-[11px] text-muted font-medium">Demo ανεφοδιασμοί</div>
            <div className="text-lg font-bold text-[#F57C00] mt-0.5">
              {summary.demoFuelLogs.length}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-elevated border border-subtle">
            <div className="text-[11px] text-muted font-medium">
              Δαπάνες / Επισκευές / Λοιπά
            </div>
            <div className="text-lg font-bold text-[#E53935] mt-0.5">
              {summary.demoEntries.length}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-elevated border border-subtle">
            <div className="text-[11px] text-muted font-medium">Demo υπενθυμίσεις</div>
            <div className="text-lg font-bold text-[#8E24AA] dark:text-[#ce93d8] mt-0.5">
              {summary.demoReminders.length}
            </div>
          </div>
        </div>

        {/* Protection & options if real/imported records exist on a demo vehicle */}
        {summary.realRecordsOnDemoVehicles > 0 && (
          <div className="p-3.5 rounded-2xl bg-sky-500/10 border border-sky-500/30 text-xs text-primary space-y-2.5">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Προστασία μη-demo εγγραφών</div>
                <p className="text-secondary mt-0.5 leading-snug">
                  Βρέθηκαν <strong>{summary.realRecordsOnDemoVehicles}</strong> καταχωρήσεις
                  πάνω στο demo όχημα. Από προεπιλογή το όχημα προστατεύεται ώστε να μη χαθούν.
                  Μπορείτε πρώτα να τις μεταφέρετε σε άλλο όχημα ή να επιλέξετε αφαίρεση όλων.
                </p>
              </div>
            </div>

            <label className="flex items-start gap-2 p-2.5 rounded-xl bg-card border border-subtle cursor-pointer">
              <input
                type="checkbox"
                checked={includeProtected}
                onChange={(e) => setIncludeProtected(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-red-600 shrink-0"
              />
              <span className="text-[11px] text-primary leading-snug">
                Διαγραφή και του demo οχήματος μαζί με τις {summary.realRecordsOnDemoVehicles}{' '}
                εγγραφές του (soft-delete).
              </span>
            </label>

            <button
              type="button"
              onClick={() => {
                setDemoCleanupOpen(false);
                navigate('/vehicles');
              }}
              className="w-full py-2 px-3 rounded-xl border border-strong text-primary font-semibold hover:bg-card inline-flex items-center justify-center gap-1.5"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>Μετάβαση στα Οχήματα για μεταφορά εγγραφών</span>
            </button>
          </div>
        )}

        {/* Active real vehicle fallback info */}
        {summary.firstRealVehicle && vehiclesCountToRemove > 0 && (
          <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-xs flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-emerald-900 dark:text-emerald-200 font-semibold flex items-center gap-1.5">
                <Car className="w-3.5 h-3.5" />
                <span className="truncate">
                  Ενεργό όχημα: {summary.firstRealVehicle.name}
                </span>
              </div>
              <div className="text-[11px] text-secondary mt-0.5">
                Θα οριστεί αυτόματα ως ενεργό & προεπιλεγμένο αν αφαιρεθεί το demo όχημα.
              </div>
            </div>
          </div>
        )}
      </div>
    </SheetModal>
  );
}
