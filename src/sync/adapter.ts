import type { SyncQueueItem, SyncTable } from '../types/models';

export interface SyncPullResult {
  data: Partial<Record<SyncTable, Array<Record<string, unknown>>>>;
  serverTime: string;
}

export interface SyncPushResult {
  applied: number;
  serverTime: string;
}

export interface SyncPingResult {
  ok: boolean;
  service?: string;
  sheetTitle?: string;
  serverTime?: string;
  error?: string;
}

export interface SyncAdapter {
  readonly name: string;
  ping(): Promise<SyncPingResult>;
  push(changes: SyncQueueItem[]): Promise<SyncPushResult>;
  pull(): Promise<SyncPullResult>;
}
