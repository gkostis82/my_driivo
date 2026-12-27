import { useId, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  FileSpreadsheet,
  FileUp,
  RotateCcw,
  Upload,
} from 'lucide-react';
import type {
  CatalogItem,
  FuelLog,
  GenericEntry,
  Reminder,
  Vehicle,
} from '../types/models';
import { analyzeImportFile, type ImportAnalysisResult } from '../lib/importData';
import { bulkImportRecords } from '../db/operations';
import { runSyncNow } from '../sync/syncEngine';
import { formatDateShort } from '../lib/format';
import { useAppStore } from '../store/useAppStore';
import { SheetModal } from './SheetModal';

interface ImportSheetProps {
  vehicles: Vehicle[];
  activeVehicle: Vehicle | null;
  catalogs: CatalogItem[];
  fuelLogs: FuelLog[];
  entries: GenericEntry[];
  reminders: Reminder[];
  autoSyncEnabled: boolean;
}

export function ImportSheet({
  vehicles,
  activeVehicle,
  catalogs,
  fuelLogs,
  entries,
  reminders,
  autoSyncEnabled,
}: ImportSheetProps) {
  const { importSheetOpen, setImportSheetOpen, showToast, setIsSyncing } = useAppStore();
  const baseId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [targetVehicleId, setTargetVehicleId] = useState(
    activeVehicle?.id ?? vehicles[0]?.id ?? ''
  );
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<ImportAnalysisResult | null>(null);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);

  const effectiveVehicleId =
    targetVehicleId || activeVehicle?.id || vehicles[0]?.id || '';

  const resetState = () => {
    setSelectedFileName(null);
    setAnalysis(null);
    setImporting(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    resetState();
    setImportSheetOpen(false);
  };

  const processFile = async (file: File) => {
    setSelectedFileName(file.name);
    const text = await file.text();
    const res = analyzeImportFile(file.name, text, effectiveVehicleId, {
      vehicles,
      catalogs,
      fuelLogs,
      entries,
      reminders,
    });
    setAnalysis(res);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void processFile(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const handleConfirmImport = async () => {
    if (!analysis || !analysis.ok) return;

    const fuelToSave = skipDuplicates
      ? analysis.newFuelLogs
      : [...analysis.newFuelLogs, ...analysis.duplicateFuelLogs];
    const entriesToSave = skipDuplicates
      ? analysis.newEntries
      : [...analysis.newEntries, ...analysis.duplicateEntries];

    const totalToSave =
      fuelToSave.length +
      entriesToSave.length +
      analysis.newVehicles.length +
      analysis.newReminders.length;

    if (totalToSave === 0) {
      showToast('Δεν υπάρχουν νέες εγγραφές για εισαγωγή.', 'info');
      return;
    }

    setImporting(true);
    try {
      const saved = await bulkImportRecords({
        vehicles: analysis.newVehicles,
        catalogs: analysis.newCatalogs,
        fuelLogs: fuelToSave,
        entries: entriesToSave,
        reminders: analysis.newReminders,
      });

      const savedCount =
        saved.fuelLogs + saved.entries + saved.vehicles + saved.reminders;
      showToast(`Εισήχθησαν επιτυχώς ${savedCount} εγγραφές!`);
      handleClose();

      if (autoSyncEnabled && navigator.onLine) {
        setIsSyncing(true);
        runSyncNow().finally(() => setIsSyncing(false));
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Σφάλμα κατά την εισαγωγή δεδομένων.',
        'error'
      );
      setImporting(false);
    }
  };

  const totalReady = analysis?.ok
    ? skipDuplicates
      ? analysis.counts.totalNewRecords
      : analysis.counts.totalNewRecords +
        analysis.duplicateFuelLogs.length +
        analysis.duplicateEntries.length
    : 0;

  return (
    <SheetModal
      open={importSheetOpen}
      onClose={handleClose}
      title="Εισαγωγή δεδομένων"
      subtitle="JSON backup ή CSV από Drivvo / my_driivo με προεπισκόπηση"
      maxWidthClass="md:max-w-xl"
      footer={
        analysis?.ok ? (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={resetState}
              className="px-3.5 py-2.5 rounded-xl border border-subtle text-secondary font-semibold text-xs hover:bg-card inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Άλλο αρχείο</span>
            </button>
            <button
              type="button"
              disabled={importing || totalReady === 0}
              onClick={handleConfirmImport}
              className="flex-1 py-3 rounded-xl bg-petrol hover:brightness-110 text-white font-bold text-sm shadow-sm disabled:opacity-50 transition-all"
            >
              {importing
                ? 'Εισαγωγή...'
                : totalReady > 0
                  ? `Εισαγωγή ${totalReady} εγγραφών`
                  : 'Όλες υπάρχουν ήδη'}
            </button>
          </div>
        ) : undefined
      }
    >
      <div className="space-y-4">
        {/* Step 1: Select Vehicle & Upload File */}
        {!analysis && (
          <>
            {vehicles.length > 0 && (
              <div>
                <label
                  htmlFor={`${baseId}-veh`}
                  className="block text-xs font-semibold text-secondary mb-1"
                >
                  Όχημα προορισμού (για αρχεία CSV)
                </label>
                <select
                  id={`${baseId}-veh`}
                  value={effectiveVehicleId}
                  onChange={(e) => setTargetVehicleId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-subtle bg-elevated text-primary text-sm outline-none focus:border-strong"
                >
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.brand} {v.model})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              className={`rounded-2xl border-2 border-dashed p-7 text-center transition-colors ${
                dragging
                  ? 'border-[#006978] bg-petrol-soft'
                  : 'border-strong bg-elevated/60 hover:bg-elevated'
              }`}
            >
              <div className="w-12 h-12 rounded-2xl bg-petrol-soft text-[#006978] dark:text-[#4dd0e1] flex items-center justify-center mx-auto mb-3">
                <Upload className="w-6 h-6" />
              </div>
              <div className="text-sm font-bold text-primary">
                Επιλέξτε ή σύρετε αρχείο JSON / CSV
              </div>
              <p className="text-xs text-muted mt-1 max-w-sm mx-auto">
                Υποστηρίζει πλήρη backups του <strong>my_driivo (.json)</strong>, εξαγωγές{' '}
                <strong>Drivvo (.csv)</strong> με πολλαπλές ενότητες (ανεφοδιασμοί, δαπάνες,
                επισκευές, έσοδα, διαδρομές) και απλά CSV.
              </p>

              <input
                ref={fileInputRef}
                id={`${baseId}-file`}
                type="file"
                accept=".json,.csv,application/json,text/csv,text/plain"
                onChange={handleFileChange}
                className="sr-only"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-petrol text-white text-xs font-bold hover:brightness-110 transition-all"
              >
                <FileUp className="w-4 h-4" />
                <span>Επιλογή αρχείου</span>
              </button>
            </div>
          </>
        )}

        {/* Parse Error */}
        {analysis && !analysis.ok && (
          <div className="space-y-3">
            <div
              role="alert"
              className="p-4 rounded-2xl bg-red-500/12 border border-red-500/30 text-sm text-red-700 dark:text-red-300 flex items-start gap-2.5"
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Αποτυχία ανάγνωσης αρχείου</div>
                <p className="text-xs mt-1">{analysis.error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={resetState}
              className="w-full py-2.5 rounded-xl border border-subtle text-sm font-semibold text-primary hover:bg-elevated"
            >
              Δοκιμή άλλου αρχείου
            </button>
          </div>
        )}

        {/* Step 2: Preview Before Saving */}
        {analysis && analysis.ok && (
          <div className="space-y-4">
            {/* Detected Format Banner */}
            <div className="p-3.5 rounded-2xl bg-petrol-soft border border-subtle flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileSpreadsheet className="w-5 h-5 text-[#006978] dark:text-[#4dd0e1] shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-primary truncate">
                    {selectedFileName}
                  </div>
                  <div className="text-[11px] text-secondary">{analysis.formatLabel}</div>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-card text-[#006978] dark:text-[#4dd0e1] shrink-0">
                {analysis.counts.totalNewRecords} νέες
              </span>
            </div>

            {/* Summary Counters */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {[
                { label: 'Ανεφοδιασμοί', count: analysis.counts.fuel, color: '#F57C00' },
                { label: 'Δαπάνες', count: analysis.counts.expense, color: '#E53935' },
                { label: 'Επισκευές', count: analysis.counts.service, color: '#6D4C41' },
                { label: 'Έσοδα', count: analysis.counts.income, color: '#2E7D32' },
                { label: 'Διαδρομές', count: analysis.counts.trip, color: '#1E88E5' },
                { label: 'Χιλιομετρητής', count: analysis.counts.odometer, color: '#546E7A' },
              ]
                .filter((x) => x.count > 0)
                .map((item) => (
                  <div
                    key={item.label}
                    className="p-2.5 rounded-xl bg-elevated border border-subtle flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-1.5 text-xs font-medium text-secondary">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      {item.label}
                    </span>
                    <span className="text-sm font-bold text-primary">{item.count}</span>
                  </div>
                ))}

              {analysis.counts.catalogs > 0 && (
                <div className="p-2.5 rounded-xl bg-elevated border border-subtle flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-secondary">Νέοι κατάλογοι</span>
                  <span className="text-sm font-bold text-primary">
                    +{analysis.counts.catalogs}
                  </span>
                </div>
              )}

              {analysis.counts.duplicates > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-500/12 border border-amber-500/30 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1 text-xs font-semibold text-amber-900 dark:text-amber-200">
                    <Copy className="w-3.5 h-3.5" />
                    Διπλότυπα
                  </span>
                  <span className="text-sm font-bold text-amber-900 dark:text-amber-200">
                    {analysis.counts.duplicates}
                  </span>
                </div>
              )}
            </div>

            {/* Deduplication toggle */}
            {analysis.counts.duplicates > 0 && (
              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-elevated border border-subtle cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  onChange={(e) => setSkipDuplicates(e.target.checked)}
                  className="w-4 h-4 accent-[#006978] rounded"
                />
                <span className="text-primary font-medium">
                  Αποφυγή διπλοεγγραφών (παράλειψη {analysis.counts.duplicates} υπαρχουσών εγγραφών)
                </span>
              </label>
            )}

            {/* Warnings if any */}
            {analysis.warnings.length > 0 && (
              <details className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs">
                <summary className="font-semibold text-amber-900 dark:text-amber-200 cursor-pointer">
                  {analysis.warnings.length} γραμμές παραλείφθηκαν λόγω ελλιπών στοιχείων
                </summary>
                <ul className="mt-2 space-y-1 text-[11px] text-secondary max-h-28 overflow-y-auto">
                  {analysis.warnings.slice(0, 20).map((w, idx) => (
                    <li key={idx}>• {w}</li>
                  ))}
                </ul>
              </details>
            )}

            {/* Preview Table */}
            {analysis.previewRows.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-secondary">
                  Προεπισκόπηση (πρώτες {analysis.previewRows.length} εγγραφές)
                </div>
                <div className="rounded-xl border border-subtle overflow-hidden divide-y divide-[var(--border-subtle)] max-h-56 overflow-y-auto">
                  {analysis.previewRows.map((row) => (
                    <div
                      key={row.id}
                      className={`px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                        row.status === 'duplicate' ? 'opacity-55 bg-elevated/40' : 'bg-card'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: row.color }}
                          />
                          <span className="font-semibold text-primary">{row.kindLabel}</span>
                          <span className="text-[11px] text-muted">
                            {formatDateShort(row.dateTime)}
                          </span>
                        </div>
                        <div className="text-[11px] text-secondary truncate mt-0.5">
                          {row.summary}
                        </div>
                      </div>
                      <div className="text-right shrink-0 flex items-center gap-2">
                        <span className="font-bold text-primary">{row.valueLabel}</span>
                        {row.status === 'duplicate' ? (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300">
                            Διπλότυπο
                          </span>
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </SheetModal>
  );
}
