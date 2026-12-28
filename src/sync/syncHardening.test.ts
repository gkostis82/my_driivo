import { afterEach, describe, expect, it, vi } from 'vitest';
import { isDemoSyncItem } from '../db/seed';
import { GoogleSheetsAdapter } from './googleSheetsAdapter';
import { pickPostSyncActiveVehicle } from './syncEngine';
import type { SyncQueueItem, Vehicle } from '../types/models';

const makeVehicle = (overrides: Partial<Vehicle>): Vehicle => ({
  id: overrides.id ?? 'veh_1',
  name: overrides.name ?? 'Honda PCX 125',
  brand: overrides.brand ?? 'Honda',
  model: overrides.model ?? 'PCX 125',
  fuelTypeIds: ['fuel_unleaded_95'],
  initialOdometerKm: 0,
  currentOdometerKm: 18000,
  isDefault: overrides.isDefault ?? false,
  isArchived: overrides.isArchived ?? false,
  deletedAt: overrides.deletedAt ?? null,
  isDemo: overrides.isDemo ?? false,
  updatedAt: '2026-12-01T00:00:00.000Z',
  syncStatus: 'synced',
});

describe('isDemoSyncItem (Requirement 3: Never push demo data)', () => {
  it('detects demo records by isDemo flag, demo ID, or soft-deleted demo payload', () => {
    expect(isDemoSyncItem('veh_demo_default', { id: 'veh_demo_default', deletedAt: '2026-12-01' })).toBe(true);
    expect(isDemoSyncItem('fuel_demo_1', { id: 'fuel_demo_1', isDemo: false })).toBe(true);
    expect(isDemoSyncItem('custom_123', { id: 'custom_123', isDemo: true, deletedAt: '2026-12-01' })).toBe(true);
    expect(isDemoSyncItem('MyDEMOItem', {})).toBe(true);
    expect(isDemoSyncItem('veh_pcx_125', { id: 'veh_pcx_125', name: 'Honda PCX 125', isDemo: false })).toBe(false);
  });
});

describe('GoogleSheetsAdapter timeout & demo exclusion', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('skips network push completely when all changes are demo items (including soft-deletes)', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const adapter = new GoogleSheetsAdapter({
      scriptUrl: 'https://script.google.com/macros/s/test/exec',
      secretToken: '',
    });

    const demoChanges: SyncQueueItem[] = [
      {
        id: 'sq_1',
        table: 'vehicles',
        recordId: 'veh_demo_default',
        operation: 'delete',
        payload: { id: 'veh_demo_default', isDemo: true, deletedAt: '2026-12-28T00:00:00Z' },
        createdAt: '2026-12-28T00:00:00Z',
        retries: 0,
      },
      {
        id: 'sq_2',
        table: 'fuelLogs',
        recordId: 'fuel_123',
        operation: 'upsert',
        payload: { id: 'fuel_123', isDemo: true },
        createdAt: '2026-12-28T00:00:00Z',
        retries: 0,
      },
    ];

    const res = await adapter.push(demoChanges);
    expect(res.applied).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('aborts hung fetch requests via AbortController timeout', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    });

    const adapter = new GoogleSheetsAdapter({
      scriptUrl: 'https://script.google.com/macros/s/test/exec',
      secretToken: '',
      timeoutMs: 30,
    });

    await expect(adapter.pull()).rejects.toThrow(/Λήξη χρονικού ορίου/);
  });
});

describe('pickPostSyncActiveVehicle (Requirement 4: Auto-select valid vehicle after sync)', () => {
  const demoVeh = makeVehicle({ id: 'veh_demo_default', name: 'Corolla', isDemo: true, isDefault: true });
  const deletedVeh = makeVehicle({ id: 'veh_deleted', name: 'Old', deletedAt: '2026-12-01T00:00:00Z' });
  const archivedVeh = makeVehicle({ id: 'veh_arch', name: 'Archived', isArchived: true });
  const realPcx = makeVehicle({ id: 'veh_pcx_125', name: 'Honda PCX 125', isDemo: false, isDefault: false });

  it('picks first active non-demo vehicle when activeVehicleId is null, deleted, missing, or archived', () => {
    const all = [demoVeh, deletedVeh, archivedVeh, realPcx];
    expect(pickPostSyncActiveVehicle(null, all)).toBe('veh_pcx_125');
    expect(pickPostSyncActiveVehicle('non_existent', all)).toBe('veh_pcx_125');
    expect(pickPostSyncActiveVehicle('veh_deleted', all)).toBe('veh_pcx_125');
    expect(pickPostSyncActiveVehicle('veh_arch', all)).toBe('veh_pcx_125');
  });

  it('upgrades from demo vehicle to real active vehicle after pull', () => {
    expect(pickPostSyncActiveVehicle('veh_demo_default', [demoVeh, realPcx])).toBe('veh_pcx_125');
  });

  it('keeps valid active real vehicle unchanged', () => {
    const secondReal = makeVehicle({ id: 'veh_real_2', name: 'Car 2', isDefault: true });
    expect(pickPostSyncActiveVehicle('veh_pcx_125', [realPcx, secondReal])).toBe('veh_pcx_125');
  });
});
