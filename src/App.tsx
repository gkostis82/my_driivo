import { useEffect, useMemo, useState } from 'react';
import { HashRouter, Route, Routes, useLocation } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { WifiOff } from 'lucide-react';
import { db, DEFAULT_SETTINGS } from './db/database';
import { ensureDatabaseSeeded, getDemoDataSummary } from './db/seed';
import { runSyncNow } from './sync/syncEngine';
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
import { SyncSettingsSheet } from './components/SyncSettingsSheet';
import { Toast } from './components/Toast';
import { HistoryPage } from './pages/HistoryPage';
import { ReportsPage } from './pages/ReportsPage';
import { VehiclesPage } from './pages/VehiclesPage';
import { CatalogsPage } from './pages/CatalogsPage';
import { PlaceholderPage } from './pages/PlaceholderPage';
import { MorePage } from './pages/MorePage';

function AppLayout() {
  const location = useLocation();
  const [ready, setReady] = useState(false);

  const {
    theme,
    setTheme,
    activeVehicleId,
    setActiveVehicleId,
    setSyncSheetOpen,
    setIsOnline,
    setIsSyncing,
    isOnline,
    showToast,
  } = useAppStore();

  // Seed IndexedDB once on boot (also upgrades catalogs from Phase 1/2)
  useEffect(() => {
    ensureDatabaseSeeded()
      .then(async () => {
        const s = await db.settings.get('app_settings');
        if (s?.theme) setTheme(s.theme);
        if (s?.activeVehicleId) setActiveVehicleId(s.activeVehicleId);
      })
      .finally(() => setReady(true));
  }, [setTheme, setActiveVehicleId]);

  // Listen to OS color scheme changes when theme === 'system'
  useEffect(() => {
    if (theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyThemeToDocument('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme]);

  // Online / Offline listeners + auto sync on reconnect
  useEffect(() => {
    const onOnline = async () => {
      setIsOnline(true);
      const s = await db.settings.get('app_settings');
      if (s?.syncConfig.provider === 'google_sheets' && s.syncConfig.autoSync) {
        setIsSyncing(true);
        const res = await runSyncNow();
        setIsSyncing(false);
        if (res.ok && (res.pushed > 0 || res.pulled > 0)) {
          showToast(`Αυτόματος συγχρονισμός: ${res.pushed} ↑ / ${res.pulled} ↓`);
        }
      }
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [setIsOnline, setIsSyncing, showToast]);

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

  const overdueReminderCount = useMemo(() => {
    const odo = activeVehicle?.currentOdometerKm ?? 0;
    return vehicleReminders.filter((r) => {
      if (r.isCompleted) return false;
      if (r.dueOdometerKm !== undefined && odo > r.dueOdometerKm) return true;
      if (r.dueDate && differenceInCalendarDays(parseISO(r.dueDate), new Date()) < 0) return true;
      return false;
    }).length;
  }, [vehicleReminders, activeVehicle]);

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
    setIsSyncing(true);
    const res = await runSyncNow();
    setIsSyncing(false);
    if (res.ok) {
      showToast(`Συγχρονισμός OK (${res.pushed} ↑ / ${res.pulled} ↓).`);
    } else {
      showToast(res.error || 'Αποτυχία συγχρονισμού.', 'error');
    }
  };

  if (!ready) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col items-center justify-center gap-3">
        <div className="w-14 h-14 rounded-2xl bg-petrol text-white flex items-center justify-center font-bold text-xl shadow-lg">
          md
        </div>
        <div className="text-sm font-medium text-secondary">Φόρτωση my_driivo...</div>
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
          <Route path="/reminders" element={<PlaceholderPage variant="reminders" />} />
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
