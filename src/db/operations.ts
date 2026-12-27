import type {
  AppSettings,
  FuelLog,
  SyncConfig,
  SyncQueueItem,
  SyncTable,
  ThemeMode,
  Vehicle,
} from '../types/models';
import { db, DEFAULT_SETTINGS } from './database';

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

async function enqueue(table: SyncTable, recordId: string, operation: 'upsert' | 'delete', payload: unknown) {
  const item: SyncQueueItem = {
    id: createId('sq'),
    table,
    recordId,
    operation,
    payload,
    createdAt: new Date().toISOString(),
    retries: 0,
    lastError: null,
  };
  await db.syncQueue.put(item);
}

export async function recalculateVehicleOdometer(vehicleId: string): Promise<void> {
  const vehicle = await db.vehicles.get(vehicleId);
  if (!vehicle) return;

  const logs = await db.fuelLogs
    .where('vehicleId')
    .equals(vehicleId)
    .filter((l) => !l.deletedAt)
    .toArray();

  const maxOdo = logs.reduce((max, l) => Math.max(max, l.odometerKm), vehicle.initialOdometerKm);
  if (maxOdo !== vehicle.currentOdometerKm) {
    const updated: Vehicle = {
      ...vehicle,
      currentOdometerKm: maxOdo,
      updatedAt: new Date().toISOString(),
      syncStatus: 'pending',
    };
    await db.vehicles.put(updated);
    await enqueue('vehicles', updated.id, 'upsert', updated);
  }
}

export interface SaveFuelLogInput {
  id?: string;
  vehicleId: string;
  dateTime: string;
  odometerKm: number;
  fuelTypeId: string;
  pricePerLiter: number;
  totalCost: number;
  liters: number;
  isFullTank: boolean;
  stationId?: string;
  driver?: string;
  paymentMethodId?: string;
  notes?: string;
}

export async function saveFuelLog(input: SaveFuelLogInput): Promise<FuelLog> {
  const now = new Date().toISOString();
  const isEdit = Boolean(input.id);
  const id = input.id ?? createId('fuel');

  const record: FuelLog = {
    id,
    vehicleId: input.vehicleId,
    dateTime: input.dateTime,
    odometerKm: Math.round(input.odometerKm),
    fuelTypeId: input.fuelTypeId,
    pricePerLiter: input.pricePerLiter,
    totalCost: input.totalCost,
    liters: input.liters,
    isFullTank: input.isFullTank,
    stationId: input.stationId || undefined,
    driver: input.driver?.trim() || undefined,
    paymentMethodId: input.paymentMethodId || undefined,
    notes: input.notes?.trim() || undefined,
    updatedAt: now,
    deletedAt: null,
    syncStatus: 'pending',
    isDemo: false,
  };

  await db.transaction('rw', [db.fuelLogs, db.vehicles, db.syncQueue], async () => {
    await db.fuelLogs.put(record);
    await enqueue('fuelLogs', record.id, 'upsert', record);
    await recalculateVehicleOdometer(record.vehicleId);
    // Keep vehicle odometer updated when moving log across vehicles
    if (isEdit) {
      const allVehicles = await db.vehicles.toArray();
      for (const v of allVehicles) {
        if (v.id !== record.vehicleId) {
          await recalculateVehicleOdometer(v.id);
        }
      }
    }
  });

  return record;
}

export async function deleteFuelLog(id: string): Promise<void> {
  const existing = await db.fuelLogs.get(id);
  if (!existing) return;
  const now = new Date().toISOString();
  const deleted: FuelLog = {
    ...existing,
    deletedAt: now,
    updatedAt: now,
    syncStatus: 'pending',
  };

  await db.transaction('rw', [db.fuelLogs, db.vehicles, db.syncQueue], async () => {
    await db.fuelLogs.put(deleted);
    await enqueue('fuelLogs', deleted.id, 'delete', deleted);
    await recalculateVehicleOdometer(existing.vehicleId);
  });
}

export async function updateVehicleProfile(
  id: string,
  patch: Partial<Pick<Vehicle, 'name' | 'brand' | 'model' | 'year' | 'plate' | 'tankCapacityL' | 'initialOdometerKm' | 'notes'>>
): Promise<Vehicle | null> {
  const existing = await db.vehicles.get(id);
  if (!existing) return null;

  const updated: Vehicle = {
    ...existing,
    ...patch,
    updatedAt: new Date().toISOString(),
    syncStatus: 'pending',
    isDemo: false,
  };

  await db.transaction('rw', [db.vehicles, db.fuelLogs, db.syncQueue], async () => {
    await db.vehicles.put(updated);
    await enqueue('vehicles', updated.id, 'upsert', updated);
    await recalculateVehicleOdometer(updated.id);
  });

  return updated;
}

export async function updateSettings(patch: Partial<Omit<AppSettings, 'id' | 'syncConfig'>>): Promise<AppSettings> {
  const existing = (await db.settings.get('app_settings')) ?? DEFAULT_SETTINGS;
  const next: AppSettings = { ...existing, ...patch, id: 'app_settings' };
  await db.settings.put(next);
  return next;
}

export async function updateThemeSetting(theme: ThemeMode): Promise<AppSettings> {
  return updateSettings({ theme });
}

export async function updateSyncConfig(patch: Partial<SyncConfig>): Promise<AppSettings> {
  const existing = (await db.settings.get('app_settings')) ?? DEFAULT_SETTINGS;
  const next: AppSettings = {
    ...existing,
    id: 'app_settings',
    syncConfig: { ...existing.syncConfig, ...patch },
  };
  await db.settings.put(next);
  return next;
}

export async function getAllActiveSnapshot() {
  const [vehicles, fuelLogs, entries, reminders, catalogs, settings] = await Promise.all([
    db.vehicles.filter((x) => !x.deletedAt).toArray(),
    db.fuelLogs.filter((x) => !x.deletedAt).toArray(),
    db.entries.filter((x) => !x.deletedAt).toArray(),
    db.reminders.filter((x) => !x.deletedAt).toArray(),
    db.catalogs.filter((x) => !x.deletedAt).toArray(),
    db.settings.get('app_settings'),
  ]);
  return { vehicles, fuelLogs, entries, reminders, catalogs, settings };
}
