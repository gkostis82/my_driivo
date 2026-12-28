import { useEffect, useMemo, useRef, useState } from 'react';
import { HashRouter, Route, Routes, useLocation } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, RefreshCw, WifiOff } from 'lucide-react';
import { db, DEFAULT_SETTINGS } from './db/database';
import { ensureDatabaseSeeded, getDemoDataSummary } from './db/seed';
import { countOverdueReminders } from './lib/reminderMath';
import { runSyncNow, triggerBackgroundSync } from './sync/syncEngine';
import { applyThemeToDocument, useAppStore } from './store/useAppStore';
import { TopBar } from './components/TopBar';
import { BottomNav } from './components/BottomNav';
import { QuickAddMenu } from './components/QuickAddMenu';
import { VehiclePickerSheet } from './components/VehiclePickerSheet';
import { ExportSheet } from './components/ExportSheet';
import { ImportSheet } from './components/ImportSheet';
import { DemoCleanupModal } from './components/DemoCleanupModal';
import { RefuelFormSheet } from './components/RefuelFormSheet';
import { EntryFormSheet } from './components/EntryFormSheet';
import { ReminderFormSheet } from './components/ReminderFormSheet';
import { SyncSettingsSheet } from './components/SyncSettingsSheet';
import { Toast } from './components/Toast';
import { HistoryPage } from './pages/HistoryPage';
import { ReportsPage } from './pages/ReportsPage';
import { RemindersPage } from './pages/RemindersPage';
import { VehiclesPage } from './pages/VehiclesPage';
import { CatalogsPage } from './pages/CatalogsPage';
import { MorePage } from './pages/MorePage';

const INIT_SAFETY_TIMEOUT_MS = 6_000;

function AppLayout() {
  const location = useLocation();
  const [ready, setReady] = useState(false);
  const [initTimedOut, setInitTimedOut] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const startupSyncTriggeredRef = useRef(false);

  const {
    theme,
    setTheme,
    activeVehicleId,
    setActiveVehicleId,
    setSyncSheetOpen,
    setIsOnline,
    isOnline,
    showToast,
  } = useAppStore();

  // Seed/open local IndexedDB first — never block initial UI on network sync.
  // Includes a 6-second safety timeout so the loading screen can never hang indefinitely.
  useEffect(() => {
    let cancelled = false;
    const safetyTimer = setTimeout(() => {
      if (!cancelled) {
        setInitTimedOut(true);
      }
    }, INIT_SAFETY_TIMEOUT_MS);

    ensureDatabaseSeeded()
      .then(async () => {
        if (cancelled) return;
        const s = await db.settings.get('app_settings');
        if (cancelled) return;
        if (s?.theme) setTheme(s.theme);
        if (s?.activeVehicleId) setActiveVehicleId(s.activeVehicleId);
        setReady(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setInitError(
          err instanceof Error
            ? err.message
            : 'Παρουσιάστηκε σφάλμα κατά το άνοιγμα της τοπικής βάσης δεδομένων.'
        );
      })
      .finally(() => {
        clearTimeout(safetyTimer);
      });

    return () => {
      cancelled = true;
      clearTimeout(safetyTimer);
    };
  }, [setTheme, setActiveVehicleId]);

  // Trigger non-blocking background auto-sync AFTER local UI is ready
  useEffect(() => {
    if (!ready || startupSyncTriggeredRef.current) return;
    startupSyncTriggeredRef.current = true;

    void db.settings
      .get('app_settings')
      .then((s) => {
        if (
          s?.syncConfig.provider === 'google_sheets' &&
          s.syncConfig.scriptUrl.trim() &&
          s.syncConfig.autoSync &&
          navigator.onLine
        ) {
          triggerBackgroundSync();
        }
      })
      .catch(() => {
        // Ignore settings read errors during background sync check
      });
  }, [ready]);

  // Listen to OS color scheme changes when theme === 'system'
  useEffect(() => {
    if (theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyThemeToDocument('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme]);

  // Online / Offline listeners + non-blocking auto sync on reconnect
  useEffect(() => {
    const onOnline = async () => {
      setIsOnline(true);
      try {
        const s = await db.settings.get('app_settings');
        if (s?.syncConfig.provider === 'google_sheets' && s.syncConfig.autoSync) {
          const res = await runSyncNow({ showErrorToast: true });
          if (res.ok && (res.pushed > 0 || res.pulled > 0)) {
            showToast(`Αυτόματος συγχρονισμός: ${res.pushed} ↑ / ${res.pulled} ↓`);
          }
        }
      } catch {
        // Handled inside runSyncNow
      }
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [setIsOnline, showToast]);

  const settings = useLiveQuery(() => db.settings.get('app_settings'), []) ?? DEFAULT_SETTINGS;
  const allVehicles = useLiveQuery(
    () => db.vehicles.filter((v) => !v.deletedAt).toArray(),
    []
  ) ?? [];
  const allFuelLogs = useLiveQuery(
    () => db.fuelLogs.filter((l) => !l.deletedAt).toArray(),
    []
  ) ?? [];
  const allEntries = useLiveQuery(
    () => db.entries.filter((e) => !e.deletedAt).toArray(),
    []
  ) ?? [];
  const allReminders = useLiveQuery(
    () => db.reminders.filter((r) => !r.deletedAt).toArray(),
    []
  ) ?? [];
  const catalogs = useLiveQuery(
    () => db.catalogs.filter((c) => !c.deletedAt).toArray(),
    []
  ) ?? [];
  const pendingCount = useLiveQuery(() => db.syncQueue.count(), []) ?? 0;

  const activeVehicles = useMemo(
    () => allVehicles.filter((v) => !v.isArchived),
    [allVehicles]
  );

  const archivedVehicleCount = allVehicles.length - activeVehicles.length;

  const activeVehicle = useMemo(() => {
    if (activeVehicleId) {
      const match = activeVehicles.find((v) => v.id === activeVehicleId);
      if (match) return match;
    }
    if (settings.activeVehicleId) {
      const match = activeVehicles.find((v) => v.id === settings.activeVehicleId);
      if (match) return match;
    }
    return activeVehicles.find((v) => v.isDefault) ?? activeVehicles[0] ?? null;
  }, [activeVehicles, activeVehicleId, settings.activeVehicleId]);

  const vehicleFuelLogs = useMemo(
    () => (activeVehicle ? allFuelLogs.filter((l) => l.vehicleId === activeVehicle.id) : []),
    [allFuelLogs, activeVehicle]
  );

  const vehicleEntries = useMemo(
    () => (activeVehicle ? allEntries.filter((e) => e.vehicleId === activeVehicle.id) : []),
    [allEntries, activeVehicle]
  );

  const vehicleReminders = useMemo(
    () => (activeVehicle ? allReminders.filter((r) => r.vehicleId === activeVehicle.id) : []),
    [allReminders, activeVehicle]
  );

  const overdueReminderCount = useMemo(
    () => countOverdueReminders(vehicleReminders, activeVehicle?.currentOdometerKm ?? 0),
    [vehicleReminders, activeVehicle]
  );

  const demoSummary = useMemo(
    () => getDemoDataSummary(allVehicles, allFuelLogs, allEntries, allReminders),
    [allVehicles, allFuelLogs, allEntries, allReminders]
  );

  const syncConfigured =
    settings.syncConfig.provider === 'google_sheets' && Boolean(settings.syncConfig.scriptUrl);
  const autoSyncEnabled = syncConfigured && settings.syncConfig.autoSync;

  const handleSyncButton = async () => {
    if (!syncConfigured) {
      setSyncSheetOpen(true);
      return;
    }
    const res = await runSyncNow();
    if (res.alreadyRunning) return;
    if (res.ok) {
      showToast(`Συγχρονισμός OK (${res.pushed} ↑ / ${res.pulled} ↓).`);
    } else {
      showToast(res.error || 'Αποτυχία συγχρονισμού.', 'error');
    }
  };

  if (!ready) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col items-center justify-center gap-4 px-5 text-center">
        <div className="w-14 h-14 rounded-2xl bg-petrol text-white flex items-center justify-center font-bold text-xl shadow-lg">
          md
        </div>
        <div className="text-sm font-medium text-secondary">
          {initError
            ? 'Πρόβλημα αρχικοποίησης'
            : initTimedOut
              ? 'Η φόρτωση καθυστερεί περισσότερο από το αναμενόμενο'
              : 'Φόρτωση my_driivo...'}
        </div>

        {(initTimedOut || initError) && (
          <div className="max-w-sm w-full bg-card border border-subtle rounded-2xl p-4 space-y-3 shadow-sm">
            <div className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300 text-left">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {initError ||
                  'Η τοπική βάση (IndexedDB) καθυστερεί να ανταποκριθεί. Δοκιμάστε επαναφόρτωση ή συνεχίστε απευθείας στην εφαρμογή.'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="flex-1 py-2.5 px-3 rounded-xl bg-petrol text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-110"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Επαναφόρτωση</span>
              </button>
              <button
                type="button"
                onClick={() => setReady(true)}
                className="flex-1 py-2.5 px-3 rounded-xl border border-subtle bg-elevated text-primary text-xs font-semibold hover:border-strong"
              >
                Συνέχεια
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas text-primary lg:pl-24">
      <TopBar
        activeVehicle={activeVehicle}
        pendingSyncCount={pendingCount}
        syncConfigured={syncConfigured}
        onSyncClick={handleSyncButton}
        showSearchButton={location.pathname === '/'}
      />

      {!isOnline && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-1.5 text-center text-xs font-medium text-amber-900 dark:text-amber-200 flex items-center justify-center gap-1.5">
          <WifiOff className="w-3.5 h-3.5" />
          <span>Λειτουργία εκτός σύνδεσης — οι αλλαγές αποθηκεύονται τοπικά.</span>
        </div>
      )}

      <main>
        <Routes>
          <Route
            path="/"
            element={
              <HistoryPage
                activeVehicle={activeVehicle}
                fuelLogs={vehicleFuelLogs}
                entries={vehicleEntries}
                reminders={vehicleReminders}
                catalogs={catalogs}
              />
            }
          />
          <Route
            path="/reports"
            element={
              <ReportsPage
                activeVehicle={activeVehicle}
                fuelLogs={vehicleFuelLogs}
                entries={vehicleEntries}
                catalogs={catalogs}
              />
            }
          />
          <Route
            path="/reminders"
            element={
              <RemindersPage
                activeVehicle={activeVehicle}
                reminders={vehicleReminders}
                autoSyncEnabled={autoSyncEnabled}
              />
            }
          />
          <Route
            path="/more"
            element={
              <MorePage
                activeVehicle={activeVehicle}
                activeVehicleCount={activeVehicles.length}
                archivedVehicleCount={archivedVehicleCount}
                syncConfig={settings.syncConfig}
                pendingCount={pendingCount}
                demoTotalCount={
                  demoSummary.hasAnyDemo
                    ? Math.max(demoSummary.total, demoSummary.demoVehicles.length)
                    : 0
                }
              />
            }
          />
          <Route
            path="/vehicles"
            element={
              <VehiclesPage
                allVehicles={allVehicles}
                activeVehicle={activeVehicle}
                fuelLogs={allFuelLogs}
                entries={allEntries}
                reminders={allReminders}
                catalogs={catalogs}
                autoSyncEnabled={autoSyncEnabled}
              />
            }
          />
          <Route
            path="/catalogs"
            element={
              <CatalogsPage
                catalogs={catalogs}
                vehicles={allVehicles}
                fuelLogs={allFuelLogs}
                entries={allEntries}
                autoSyncEnabled={autoSyncEnabled}
              />
            }
          />
        </Routes>
      </main>

      <BottomNav reminderBadge={overdueReminderCount} />

      {/* Sheets & Modals */}
      <QuickAddMenu />
      <VehiclePickerSheet vehicles={activeVehicles} activeVehicle={activeVehicle} />
      <ExportSheet
        logs={allFuelLogs}
        entries={allEntries}
        vehicles={allVehicles}
        catalogs={catalogs}
      />
      <ImportSheet
        vehicles={activeVehicles}
        activeVehicle={activeVehicle}
        catalogs={catalogs}
        fuelLogs={allFuelLogs}
        entries={allEntries}
        reminders={allReminders}
        autoSyncEnabled={autoSyncEnabled}
      />
      <DemoCleanupModal
        vehicles={allVehicles}
        fuelLogs={allFuelLogs}
        entries={allEntries}
        reminders={allReminders}
        autoSyncEnabled={autoSyncEnabled}
      />
      <SyncSettingsSheet syncConfig={settings.syncConfig} pendingCount={pendingCount} />
      <RefuelFormSheet
        vehicles={activeVehicles}
        activeVehicle={activeVehicle}
        fuelLogs={allFuelLogs}
        catalogs={catalogs}
        autoSyncEnabled={autoSyncEnabled}
      />
      <EntryFormSheet
        vehicles={activeVehicles}
        activeVehicle={activeVehicle}
        fuelLogs={allFuelLogs}
        entries={allEntries}
        catalogs={catalogs}
        autoSyncEnabled={autoSyncEnabled}
      />
      <ReminderFormSheet
        vehicles={activeVehicles}
        activeVehicle={activeVehicle}
        autoSyncEnabled={autoSyncEnabled}
      />
      <Toast />
    </div>
  );
}

export default function App() {
  return (
    <HashRouter>
      <AppLayout />
    </HashRouter>
  );
}
