import { db, DEFAULT_SETTINGS } from '../db/database';
import { updateSyncConfig } from '../db/operations';
import type { SyncConfig, SyncTable } from '../types/models';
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
  error?: string;
}

let inFlight: Promise<SyncRunSummary> | null = null;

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
 * Drains the local outbox queue to the configured cloud adapter and pulls newer
 * remote records using last-write-wins timestamp comparison.
 */
export function runSyncNow(): Promise<SyncRunSummary> {
  if (inFlight) return inFlight;

  inFlight = (async () => {
    try {
      const settings = (await db.settings.get('app_settings')) ?? DEFAULT_SETTINGS;
      const adapter = buildSyncAdapter(settings.syncConfig);
      if (!adapter) {
        return {
          ok: false,
          pushed: 0,
          pulled: 0,
          error: 'Δεν έχει ρυθμιστεί σύνδεση Google Sheets.',
        };
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return {
          ok: false,
          pushed: 0,
          pulled: 0,
          error: 'Εκτός σύνδεσης — οι αλλαγές παραμένουν αποθηκευμένες τοπικά.',
        };
      }

      // 1. Push pending local changes
      const pending = await db.syncQueue.orderBy('createdAt').toArray();
      let pushed = 0;
      if (pending.length > 0) {
        const pushRes = await adapter.push(pending);
        pushed = pushRes.applied;
        const ids = pending.map((p) => p.id);
        await db.syncQueue.bulkDelete(ids);

        // Mark local records as synced
        for (const item of pending) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const tbl = db[item.table] as any;
          const rec = await tbl.get(item.recordId);
          if (rec && rec.syncStatus === 'pending') {
            await tbl.put({ ...rec, syncStatus: 'synced' });
          }
        }
      }

      // 2. Pull remote changes and merge
      const pullRes = await adapter.pull();
      let pulled = 0;
      const tables: SyncTable[] = ['vehicles', 'fuelLogs', 'entries', 'reminders', 'catalogs'];
      for (const tbl of tables) {
        const rows = pullRes.data[tbl];
        if (rows) {
          pulled += await mergeRemoteTable(tbl, rows);
        }
      }

      await updateSyncConfig({
        lastSyncAt: pullRes.serverTime,
        lastError: null,
      });

      return { ok: true, pushed, pulled };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Άγνωστο σφάλμα συγχρονισμού.';
      await updateSyncConfig({ lastError: msg });
      return { ok: false, pushed: 0, pulled: 0, error: msg };
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}
