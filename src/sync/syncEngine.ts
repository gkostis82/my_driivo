import { db, DEFAULT_SETTINGS } from '../db/database';
import {
  recalculateVehicleOdometer,
  updateSettings,
  updateSyncConfig,
} from '../db/operations';
import { isDemoRecord, isDemoSyncItem } from '../db/seed';
import { useAppStore } from '../store/useAppStore';
import type { SyncConfig, SyncTable, Vehicle } from '../types/models';
import type { SyncAdapter } from './adapter';
import { GoogleSheetsAdapter } from './googleSheetsAdapter';

export function buildSyncAdapter(config: SyncConfig): SyncAdapter | null {
  if (config.provider === 'google_sheets' && config.scriptUrl.trim()) {
    return new GoogleSheetsAdapter({
      scriptUrl: config.scriptUrl,
      secretToken: config.secretToken,
    });
  }
  return null;
}

export interface SyncRunSummary {
  ok: boolean;
  pushed: number;
  pulled: number;
  alreadyRunning?: boolean;
  error?: string;
}

export interface RunSyncOptions {
  /** Show an error toast automatically if sync fails (ignored when alreadyRunning). */
  showErrorToast?: boolean;
  /** Optional custom adapter for testing. */
  adapterOverride?: SyncAdapter;
}

const PUSH_CHUNK_SIZE = 200;

let syncLocked = false;

export function isSyncLocked(): boolean {
  return syncLocked;
}

async function mergeRemoteTable(
  tableName: SyncTable,
  rows: Array<Record<string, unknown>>
): Promise<number> {
  if (!Array.isArray(rows) || rows.length === 0) return 0;

  let merged = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const table = db[tableName] as any;

  for (const remote of rows) {
    const id = typeof remote.id === 'string' ? remote.id : null;
    if (!id) continue;
    const remoteUpdated = typeof remote.updatedAt === 'string' ? remote.updatedAt : '';
    const local = await table.get(id);

    if (!local || (remoteUpdated && (!local.updatedAt || remoteUpdated > local.updatedAt))) {
      await table.put({ ...remote, syncStatus: 'synced' });
      merged++;
    }
  }
  return merged;
}

/**
 * Picks the best active vehicle after a pull/sync:
 * - If current `activeVehicleId` is empty or points to a missing/deleted/archived vehicle,
 *   auto-selects the first active non-demo vehicle (`!deletedAt && !isArchived && !isDemo`).
 * - If current `activeVehicleId` is a demo vehicle and a real active vehicle exists in IndexedDB
 *   (e.g. freshly pulled on a new device), switches automatically to the real vehicle.
 */
export function pickPostSyncActiveVehicle(
  currentActiveId: string | null,
  vehicles: Vehicle[]
): string | null {
  const realActive = vehicles.filter(
    (v) => !v.deletedAt && !v.isArchived && !isDemoRecord(v)
  );
  const preferredReal = realActive.find((v) => v.isDefault) ?? realActive[0] ?? null;

  const current = currentActiveId
    ? vehicles.find((v) => v.id === currentActiveId) ?? null
    : null;

  const isCurrentValid = Boolean(current && !current.deletedAt && !current.isArchived);

  if (!isCurrentValid) {
    if (preferredReal) return preferredReal.id;
    const anyActive = vehicles.filter((v) => !v.deletedAt && !v.isArchived);
    return (anyActive.find((v) => v.isDefault) ?? anyActive[0])?.id ?? null;
  }

  // Upgrade from demo vehicle to real vehicle once real vehicles are present
  if (current && isDemoRecord(current) && preferredReal) {
    return preferredReal.id;
  }

  return currentActiveId;
}

async function ensureActiveVehicleAfterSync(): Promise<void> {
  const [settings, allVehicles] = await Promise.all([
    db.settings.get('app_settings'),
    db.vehicles.toArray(),
  ]);
  const currentId =
    useAppStore.getState().activeVehicleId ?? settings?.activeVehicleId ?? null;
  const nextId = pickPostSyncActiveVehicle(currentId, allVehicles);

  if (nextId !== settings?.activeVehicleId) {
    await updateSettings({ activeVehicleId: nextId });
  }
  if (nextId !== useAppStore.getState().activeVehicleId) {
    useAppStore.getState().setActiveVehicleId(nextId);
  }
}

/**
 * Drains the local outbox queue (excluding all demo records, in chunks) to the
 * configured cloud adapter and pulls newer remote records using last-write-wins.
 * Protected by an exclusive sync lock and try/catch/finally so `isSyncing` always resets.
 */
export async function runSyncNow(options?: RunSyncOptions): Promise<SyncRunSummary> {
  if (syncLocked) {
    return {
      ok: false,
      pushed: 0,
      pulled: 0,
      alreadyRunning: true,
      error: 'Εκτελείται ήδη συγχρονισμός.',
    };
  }

  syncLocked = true;
  useAppStore.getState().setIsSyncing(true);

  try {
    const settings = (await db.settings.get('app_settings')) ?? DEFAULT_SETTINGS;
    const adapter = options?.adapterOverride ?? buildSyncAdapter(settings.syncConfig);
    if (!adapter) {
      return {
        ok: false,
        pushed: 0,
        pulled: 0,
        error: 'Δεν έχει ρυθμιστεί σύνδεση Google Sheets.',
      };
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const offlineMsg =
        'Εκτός σύνδεσης — οι αλλαγές παραμένουν αποθηκευμένες τοπικά.';
      if (options?.showErrorToast) {
        useAppStore.getState().showToast(offlineMsg, 'error');
      }
      return {
        ok: false,
        pushed: 0,
        pulled: 0,
        error: offlineMsg,
      };
    }

    // 1. Filter out ALL demo records (isDemo: true or id containing "demo", incl. soft-deletes)
    const pendingAll = await db.syncQueue.orderBy('createdAt').toArray();
    const demoQueueIds: string[] = [];
    const realPending = pendingAll.filter((item) => {
      if (isDemoSyncItem(item.recordId, item.payload)) {
        demoQueueIds.push(item.id);
        return false;
      }
      return true;
    });

    if (demoQueueIds.length > 0) {
      await db.syncQueue.bulkDelete(demoQueueIds);
    }

    // 2. Push real pending local changes in safe chunks
    let pushed = 0;
    for (let i = 0; i < realPending.length; i += PUSH_CHUNK_SIZE) {
      const chunk = realPending.slice(i, i + PUSH_CHUNK_SIZE);
      const pushRes = await adapter.push(chunk);
      pushed += pushRes.applied;
      const ids = chunk.map((p) => p.id);
      await db.syncQueue.bulkDelete(ids);

      // Mark local records as synced
      for (const item of chunk) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const tbl = db[item.table] as any;
        const rec = await tbl.get(item.recordId);
        if (rec && rec.syncStatus === 'pending') {
          await tbl.put({ ...rec, syncStatus: 'synced' });
        }
      }
    }

    // 3. Pull remote changes and merge
    const pullRes = await adapter.pull();
    let pulled = 0;
    const tables: SyncTable[] = ['vehicles', 'fuelLogs', 'entries', 'reminders', 'catalogs'];
    for (const tbl of tables) {
      const rows = pullRes.data[tbl];
      if (rows) {
        pulled += await mergeRemoteTable(tbl, rows);
      }
    }

    if (pulled > 0) {
      const activeVehicles = await db.vehicles.filter((v) => !v.deletedAt).toArray();
      for (const v of activeVehicles) {
        await recalculateVehicleOdometer(v.id);
      }
    }

    // 4. Auto-select valid active real vehicle after pull/sync
    await ensureActiveVehicleAfterSync();

    await updateSyncConfig({
      lastSyncAt: pullRes.serverTime,
      lastError: null,
    });

    return { ok: true, pushed, pulled };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Άγνωστο σφάλμα συγχρονισμού.';
    try {
      await updateSyncConfig({ lastError: msg });
    } catch {
      // Never prevent finally from resetting lock & UI state
    }
    if (options?.showErrorToast) {
      useAppStore.getState().showToast(`Σφάλμα συγχρονισμού: ${msg}`, 'error');
    }
    return { ok: false, pushed: 0, pulled: 0, error: msg };
  } finally {
    syncLocked = false;
    useAppStore.getState().setIsSyncing(false);
  }
}

/**
 * Fires a non-blocking background sync (e.g. after saving a form or on app boot).
 * Surfaces a clear toast if sync fails or times out, while silently skipping if locked.
 */
export function triggerBackgroundSync(): void {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  void runSyncNow({ showErrorToast: true });
}
