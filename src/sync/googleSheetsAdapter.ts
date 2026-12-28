import { isDemoSyncItem } from '../db/seed';
import type { SyncQueueItem } from '../types/models';
import type { SyncAdapter, SyncPingResult, SyncPullResult, SyncPushResult } from './adapter';

export interface GoogleSheetsConfig {
  scriptUrl: string;
  secretToken: string;
  timeoutMs?: number;
}

export const SYNC_FETCH_TIMEOUT_MS = 20_000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number = SYNC_FETCH_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(
        `Λήξη χρονικού ορίου (${Math.round(timeoutMs / 1000)} δευτ.) — το Google Sheets δεν αποκρίθηκε έγκαιρα.`
      );
    }
    if (err instanceof TypeError) {
      throw new Error('Αποτυχία δικτύου — ελέγξτε τη σύνδεσή σας στο διαδίκτυο.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sync adapter communicating with Google Apps Script Web App (`google-apps-script/Code.gs`).
 * Uses `text/plain` on POST to avoid CORS preflight failures on Google Apps Script endpoints,
 * enforces a 20s AbortController timeout on every request, and blocks demo records from push.
 */
export class GoogleSheetsAdapter implements SyncAdapter {
  readonly name = 'Google Sheets (Apps Script)';
  private config: GoogleSheetsConfig;

  constructor(config: GoogleSheetsConfig) {
    this.config = config;
  }

  private get url(): string {
    return this.config.scriptUrl.trim();
  }

  private get timeoutMs(): number {
    return this.config.timeoutMs ?? SYNC_FETCH_TIMEOUT_MS;
  }

  async ping(): Promise<SyncPingResult> {
    if (!this.url) {
      return { ok: false, error: 'Δεν έχει οριστεί URL του Google Apps Script.' };
    }
    try {
      const qs = new URLSearchParams({ action: 'ping' });
      if (this.config.secretToken.trim()) {
        qs.set('token', this.config.secretToken.trim());
      }
      const sep = this.url.includes('?') ? '&' : '?';
      const res = await fetchWithTimeout(
        `${this.url}${sep}${qs.toString()}`,
        { method: 'GET', redirect: 'follow' },
        this.timeoutMs
      );
      if (!res.ok) {
        return { ok: false, error: `HTTP ${res.status}: Αποτυχία επικοινωνίας.` };
      }
      return (await res.json()) as SyncPingResult;
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Αποτυχία σύνδεσης με Google Sheets.',
      };
    }
  }

  async push(changes: SyncQueueItem[]): Promise<SyncPushResult> {
    if (!this.url) {
      throw new Error('Δεν έχει οριστεί URL του Google Apps Script.');
    }

    // Defense-in-depth: never upload any demo records (including soft-deletes)
    const sanitized = changes.filter((c) => !isDemoSyncItem(c.recordId, c.payload));
    if (sanitized.length === 0) {
      return { applied: 0, serverTime: new Date().toISOString() };
    }

    const res = await fetchWithTimeout(
      this.url,
      {
        method: 'POST',
        redirect: 'follow',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify({
          action: 'push',
          token: this.config.secretToken.trim(),
          changes: sanitized.map((c) => ({
            table: c.table,
            recordId: c.recordId,
            operation: c.operation,
            payload: c.payload,
          })),
        }),
      },
      this.timeoutMs
    );

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: Αποτυχία αποστολής αλλαγών.`);
    }
    const data = (await res.json()) as {
      ok: boolean;
      error?: string;
      applied?: number;
      serverTime?: string;
    };
    if (!data.ok) {
      throw new Error(data.error || 'Σφάλμα κατά την αποθήκευση στο Google Sheet.');
    }
    return {
      applied: data.applied ?? sanitized.length,
      serverTime: data.serverTime ?? new Date().toISOString(),
    };
  }

  async pull(): Promise<SyncPullResult> {
    if (!this.url) {
      throw new Error('Δεν έχει οριστεί URL του Google Apps Script.');
    }
    const qs = new URLSearchParams({ action: 'pull' });
    if (this.config.secretToken.trim()) {
      qs.set('token', this.config.secretToken.trim());
    }
    const sep = this.url.includes('?') ? '&' : '?';
    const res = await fetchWithTimeout(
      `${this.url}${sep}${qs.toString()}`,
      { method: 'GET', redirect: 'follow' },
      this.timeoutMs
    );
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: Αποτυχία ανάκτησης δεδομένων.`);
    }
    const data = (await res.json()) as {
      ok: boolean;
      error?: string;
      data?: SyncPullResult['data'];
      serverTime?: string;
    };
    if (!data.ok) {
      throw new Error(data.error || 'Σφάλμα κατά την ανάκτηση από το Google Sheet.');
    }
    return {
      data: data.data ?? {},
      serverTime: data.serverTime ?? new Date().toISOString(),
    };
  }
}
