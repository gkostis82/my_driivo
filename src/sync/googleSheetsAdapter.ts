import type { SyncQueueItem } from '../types/models';
import type { SyncAdapter, SyncPingResult, SyncPullResult, SyncPushResult } from './adapter';

export interface GoogleSheetsConfig {
  scriptUrl: string;
  secretToken: string;
}

/**
 * Sync adapter communicating with Google Apps Script Web App (`google-apps-script/Code.gs`).
 * Uses `text/plain` on POST to avoid CORS preflight failures on Google Apps Script endpoints.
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

  async ping(): Promise<SyncPingResult> {
    if (!this.url) {
      return { ok: false, error: 'Δεν έχει οριστεί URL του Google Apps Script.' };
    }
    const qs = new URLSearchParams({ action: 'ping' });
    if (this.config.secretToken.trim()) {
      qs.set('token', this.config.secretToken.trim());
    }
    const sep = this.url.includes('?') ? '&' : '?';
    const res = await fetch(`${this.url}${sep}${qs.toString()}`, {
      method: 'GET',
      redirect: 'follow',
    });
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}: Αποτυχία επικοινωνίας.` };
    }
    return (await res.json()) as SyncPingResult;
  }

  async push(changes: SyncQueueItem[]): Promise<SyncPushResult> {
    if (!this.url) {
      throw new Error('Δεν έχει οριστεί URL του Google Apps Script.');
    }
    const res = await fetch(this.url, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action: 'push',
        token: this.config.secretToken.trim(),
        changes: changes.map((c) => ({
          table: c.table,
          recordId: c.recordId,
          operation: c.operation,
          payload: c.payload,
        })),
      }),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: Αποτυχία αποστολής αλλαγών.`);
    }
    const data = (await res.json()) as { ok: boolean; error?: string; applied?: number; serverTime?: string };
    if (!data.ok) {
      throw new Error(data.error || 'Σφάλμα κατά την αποθήκευση στο Google Sheet.');
    }
    return {
      applied: data.applied ?? changes.length,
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
    const res = await fetch(`${this.url}${sep}${qs.toString()}`, {
      method: 'GET',
      redirect: 'follow',
    });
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
