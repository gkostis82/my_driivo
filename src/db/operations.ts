import type {
  AppSettings,
  CatalogItem,
  CatalogKind,
  EntryType,
  FuelLog,
  GenericEntry,
  Reminder,
  ReminderTemplateKey,
  SyncConfig,
  SyncQueueItem,
  SyncTable,
  ThemeMode,
  Vehicle,
} from '../types/models';
import { computeCompletedReminderState } from '../lib/reminderMath';
import { db, DEFAULT_SETTINGS } from './database';

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

async function enqueue(
  table: SyncTable,
  recordId: string,
  operation: 'upsert' | 'delete',
  payload: unknown
) {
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

  const [logs, entries] = await Promise.all([
    db.fuelLogs
      .where('vehicleId')
      .equals(vehicleId)
      .filter((l) => !l.deletedAt)
      .toArray(),
    db.entries
      .where('vehicleId')
      .equals(vehicleId)
      .filter((e) => !e.deletedAt && typeof e.odometerKm === 'number' && e.odometerKm > 0)
      .toArray(),
  ]);

  const maxFromLogs = logs.reduce((max, l) => Math.max(max, l.odometerKm), vehicle.initialOdometerKm);
  const maxOdo = entries.reduce((max, e) => Math.max(max, e.odometerKm ?? 0), maxFromLogs);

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

  await db.transaction('rw', [db.fuelLogs, db.entries, db.vehicles, db.syncQueue], async () => {
    await db.fuelLogs.put(record);
    await enqueue('fuelLogs', record.id, 'upsert', record);
    await recalculateVehicleOdometer(record.vehicleId);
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

  await db.transaction('rw', [db.fuelLogs, db.entries, db.vehicles, db.syncQueue], async () => {
    await db.fuelLogs.put(deleted);
    await enqueue('fuelLogs', deleted.id, 'delete', deleted);
    await recalculateVehicleOdometer(existing.vehicleId);
  });
}

export interface SaveGenericEntryInput {
  id?: string;
  type: EntryType;
  vehicleId: string;
  dateTime: string;
  odometerKm?: number;
  amount?: number;
  categoryId?: string;
  vendorId?: string;
  paymentMethodId?: string;
  driver?: string;
  notes?: string;
  metadata?: Record<string, unknown>;
}

export async function saveGenericEntry(input: SaveGenericEntryInput): Promise<GenericEntry> {
  const now = new Date().toISOString();
  const isEdit = Boolean(input.id);
  const id = input.id ?? createId(input.type.slice(0, 3));

  const record: GenericEntry = {
    id,
    type: input.type,
    vehicleId: input.vehicleId,
    dateTime: input.dateTime,
    odometerKm:
      typeof input.odometerKm === 'number' && Number.isFinite(input.odometerKm) && input.odometerKm > 0
        ? Math.round(input.odometerKm)
        : undefined,
    amount:
      typeof input.amount === 'number' && Number.isFinite(input.amount) && input.amount >= 0
        ? Math.round((input.amount + Number.EPSILON) * 100) / 100
        : undefined,
    categoryId: input.categoryId || undefined,
    vendorId: input.vendorId || undefined,
    paymentMethodId: input.paymentMethodId || undefined,
    driver: input.driver?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
    metadata: input.metadata && Object.keys(input.metadata).length > 0 ? input.metadata : undefined,
    updatedAt: now,
    deletedAt: null,
    syncStatus: 'pending',
    isDemo: false,
  };

  await db.transaction('rw', [db.entries, db.fuelLogs, db.vehicles, db.syncQueue], async () => {
    await db.entries.put(record);
    await enqueue('entries', record.id, 'upsert', record);
    await recalculateVehicleOdometer(record.vehicleId);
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

export async function deleteGenericEntry(id: string): Promise<void> {
  const existing = await db.entries.get(id);
  if (!existing) return;
  const now = new Date().toISOString();
  const deleted: GenericEntry = {
    ...existing,
    deletedAt: now,
    updatedAt: now,
    syncStatus: 'pending',
  };

  await db.transaction('rw', [db.entries, db.fuelLogs, db.vehicles, db.syncQueue], async () => {
    await db.entries.put(deleted);
    await enqueue('entries', deleted.id, 'delete', deleted);
    await recalculateVehicleOdometer(existing.vehicleId);
  });
}

// ============================================================
// Reminders CRUD, Complete (with Repeat Rescheduling) & Soft-Delete
// ============================================================

export interface SaveReminderInput {
  id?: string;
  vehicleId: string;
  title: string;
  templateKey?: ReminderTemplateKey;
  dueOdometerKm?: number;
  dueDate?: string;
  repeatEveryKm?: number;
  repeatEveryMonths?: number;
  notes?: string;
}

export async function saveReminder(input: SaveReminderInput): Promise<Reminder> {
  const now = new Date().toISOString();
  const existing = input.id ? await db.reminders.get(input.id) : undefined;
  const id = input.id ?? createId('rem');

  const record: Reminder = {
    id,
    vehicleId: input.vehicleId,
    title: input.title.trim(),
    templateKey: input.templateKey || undefined,
    dueOdometerKm:
      typeof input.dueOdometerKm === 'number' &&
      Number.isFinite(input.dueOdometerKm) &&
      input.dueOdometerKm > 0
        ? Math.round(input.dueOdometerKm)
        : undefined,
    dueDate: input.dueDate?.trim() || undefined,
    repeatEveryKm:
      typeof input.repeatEveryKm === 'number' &&
      Number.isFinite(input.repeatEveryKm) &&
      input.repeatEveryKm > 0
        ? Math.round(input.repeatEveryKm)
        : undefined,
    repeatEveryMonths:
      typeof input.repeatEveryMonths === 'number' &&
      Number.isFinite(input.repeatEveryMonths) &&
      input.repeatEveryMonths > 0
        ? Math.round(input.repeatEveryMonths)
        : undefined,
    isCompleted: existing ? existing.isCompleted : false,
    completedAt: existing?.completedAt ?? null,
    notes: input.notes?.trim() || undefined,
    updatedAt: now,
    deletedAt: null,
    syncStatus: 'pending',
    isDemo: false,
  };

  await db.transaction('rw', [db.reminders, db.syncQueue], async () => {
    await db.reminders.put(record);
    await enqueue('reminders', record.id, 'upsert', record);
  });

  return record;
}

export async function completeReminder(
  id: string,
  currentOdometerKm?: number
): Promise<{ reminder: Reminder; rescheduled: boolean } | null> {
  const existing = await db.reminders.get(id);
  if (!existing || existing.deletedAt) return null;

  let effectiveOdo =
    typeof currentOdometerKm === 'number' && Number.isFinite(currentOdometerKm)
      ? currentOdometerKm
      : 0;

  if (effectiveOdo <= 0) {
    const vehicle = await db.vehicles.get(existing.vehicleId);
    if (vehicle) {
      effectiveOdo = vehicle.currentOdometerKm;
    }
  }

  const { next, rescheduled } = computeCompletedReminderState(existing, effectiveOdo);

  await db.transaction('rw', [db.reminders, db.syncQueue], async () => {
    await db.reminders.put(next);
    await enqueue('reminders', next.id, 'upsert', next);
  });

  return { reminder: next, rescheduled };
}

export async function reopenReminder(id: string): Promise<Reminder | null> {
  const existing = await db.reminders.get(id);
  if (!existing || existing.deletedAt) return null;

  const now = new Date().toISOString();
  const updated: Reminder = {
    ...existing,
    isCompleted: false,
    completedAt: null,
    updatedAt: now,
    syncStatus: 'pending',
    isDemo: false,
  };

  await db.transaction('rw', [db.reminders, db.syncQueue], async () => {
    await db.reminders.put(updated);
    await enqueue('reminders', updated.id, 'upsert', updated);
  });

  return updated;
}

export async function deleteReminder(id: string): Promise<void> {
  const existing = await db.reminders.get(id);
  if (!existing) return;

  const now = new Date().toISOString();
  const deleted: Reminder = {
    ...existing,
    deletedAt: now,
    updatedAt: now,
    syncStatus: 'pending',
  };

  await db.transaction('rw', [db.reminders, db.syncQueue], async () => {
    await db.reminders.put(deleted);
    await enqueue('reminders', deleted.id, 'delete', deleted);
  });
}

// ============================================================
// Phase 3: Multi-Vehicle CRUD, Archive, Delete & Transfer
// ============================================================

export interface SaveVehicleInput {
  id?: string;
  name: string;
  brand: string;
  model: string;
  year?: number;
  plate?: string;
  tankCapacityL?: number;
  initialOdometerKm: number;
  currentOdometerKm?: number;
  fuelTypeIds: string[];
  isDefault?: boolean;
  notes?: string;
}

export async function saveVehicle(input: SaveVehicleInput): Promise<Vehicle> {
  const now = new Date().toISOString();
  const isEdit = Boolean(input.id);
  const id = input.id ?? createId('veh');

  let saved!: Vehicle;

  await db.transaction('rw', [db.vehicles, db.fuelLogs, db.entries, db.settings, db.syncQueue], async () => {
    const existing = isEdit ? await db.vehicles.get(id) : undefined;
    const allActive = await db.vehicles.filter((v) => !v.deletedAt && !v.isArchived).toArray();

    // Determine max logged odometer so we never drop below logged entries
    const [logs, entries] = isEdit
      ? await Promise.all([
          db.fuelLogs.where('vehicleId').equals(id).filter((l) => !l.deletedAt).toArray(),
          db.entries
            .where('vehicleId')
            .equals(id)
            .filter((e) => !e.deletedAt && typeof e.odometerKm === 'number')
            .toArray(),
        ])
      : [[], []];

    const maxLogged = Math.max(
      logs.reduce((m, l) => Math.max(m, l.odometerKm), 0),
      entries.reduce((m, e) => Math.max(m, e.odometerKm ?? 0), 0)
    );

    const initOdo = Math.max(0, Math.round(input.initialOdometerKm || 0));
    const requestedCurrent =
      input.currentOdometerKm !== undefined && Number.isFinite(input.currentOdometerKm)
        ? Math.round(input.currentOdometerKm)
        : existing?.currentOdometerKm ?? initOdo;
    const finalCurrentOdo = Math.max(initOdo, requestedCurrent, maxLogged);

    const shouldBeDefault = Boolean(input.isDefault) || (!isEdit && allActive.length === 0);

    if (shouldBeDefault) {
      for (const other of allActive) {
        if (other.id !== id && other.isDefault) {
          const cleared: Vehicle = {
            ...other,
            isDefault: false,
            updatedAt: now,
            syncStatus: 'pending',
          };
          await db.vehicles.put(cleared);
          await enqueue('vehicles', cleared.id, 'upsert', cleared);
        }
      }
    }

    saved = {
      id,
      name: input.name.trim(),
      brand: input.brand.trim(),
      model: input.model.trim(),
      year: input.year && Number.isFinite(input.year) ? Math.round(input.year) : undefined,
      plate: input.plate?.trim() || undefined,
      fuelTypeIds: input.fuelTypeIds.length > 0 ? input.fuelTypeIds : ['fuel_unleaded_95'],
      tankCapacityL:
        input.tankCapacityL && Number.isFinite(input.tankCapacityL) && input.tankCapacityL > 0
          ? Math.round(input.tankCapacityL * 10) / 10
          : undefined,
      initialOdometerKm: initOdo,
      currentOdometerKm: finalCurrentOdo,
      isDefault: shouldBeDefault || Boolean(existing?.isDefault && input.isDefault !== false),
      isArchived: existing?.isArchived ?? false,
      notes: input.notes?.trim() || undefined,
      updatedAt: now,
      deletedAt: null,
      syncStatus: 'pending',
      isDemo: false,
    };

    await db.vehicles.put(saved);
    await enqueue('vehicles', saved.id, 'upsert', saved);

    if (shouldBeDefault) {
      const settings = (await db.settings.get('app_settings')) ?? DEFAULT_SETTINGS;
      await db.settings.put({ ...settings, id: 'app_settings', activeVehicleId: saved.id });
    }
  });

  return saved;
}

export async function setDefaultVehicle(vehicleId: string): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction('rw', [db.vehicles, db.settings, db.syncQueue], async () => {
    const all = await db.vehicles.filter((v) => !v.deletedAt).toArray();
    for (const v of all) {
      const shouldBeDefault = v.id === vehicleId;
      if (v.isDefault !== shouldBeDefault || (shouldBeDefault && v.isArchived)) {
        const updated: Vehicle = {
          ...v,
          isDefault: shouldBeDefault,
          isArchived: shouldBeDefault ? false : v.isArchived,
          updatedAt: now,
          syncStatus: 'pending',
        };
        await db.vehicles.put(updated);
        await enqueue('vehicles', updated.id, 'upsert', updated);
      }
    }
    const settings = (await db.settings.get('app_settings')) ?? DEFAULT_SETTINGS;
    await db.settings.put({ ...settings, id: 'app_settings', activeVehicleId: vehicleId });
  });
}

export async function archiveVehicle(
  vehicleId: string,
  isArchived: boolean
): Promise<{ nextActiveVehicleId: string | null }> {
  const now = new Date().toISOString();
  let nextActiveVehicleId: string | null = null;

  await db.transaction('rw', [db.vehicles, db.settings, db.syncQueue], async () => {
    const target = await db.vehicles.get(vehicleId);
    if (!target || target.deletedAt) return;

    const updated: Vehicle = {
      ...target,
      isArchived,
      isDefault: isArchived ? false : target.isDefault,
      updatedAt: now,
      syncStatus: 'pending',
    };
    await db.vehicles.put(updated);
    await enqueue('vehicles', updated.id, 'upsert', updated);

    const settings = (await db.settings.get('app_settings')) ?? DEFAULT_SETTINGS;
    const remainingActive = await db.vehicles
      .filter((v) => !v.deletedAt && !v.isArchived)
      .toArray();

    if (isArchived && settings.activeVehicleId === vehicleId) {
      const replacement = remainingActive.find((v) => v.isDefault) ?? remainingActive[0] ?? null;
      nextActiveVehicleId = replacement?.id ?? null;
      if (replacement && !replacement.isDefault) {
        const promoted: Vehicle = {
          ...replacement,
          isDefault: true,
          updatedAt: now,
          syncStatus: 'pending',
        };
        await db.vehicles.put(promoted);
        await enqueue('vehicles', promoted.id, 'upsert', promoted);
      }
      await db.settings.put({ ...settings, id: 'app_settings', activeVehicleId: nextActiveVehicleId });
    } else if (!isArchived && !settings.activeVehicleId) {
      nextActiveVehicleId = vehicleId;
      await db.settings.put({ ...settings, id: 'app_settings', activeVehicleId: vehicleId });
    } else {
      nextActiveVehicleId = settings.activeVehicleId;
    }
  });

  return { nextActiveVehicleId };
}

export async function softDeleteVehicle(
  vehicleId: string,
  deleteLinkedRecords = true
): Promise<{ deletedLinked: number; nextActiveVehicleId: string | null }> {
  const now = new Date().toISOString();
  let deletedLinked = 0;
  let nextActiveVehicleId: string | null = null;

  await db.transaction(
    'rw',
    [db.vehicles, db.fuelLogs, db.entries, db.reminders, db.settings, db.syncQueue],
    async () => {
      const target = await db.vehicles.get(vehicleId);
      if (!target) return;

      const deletedVehicle: Vehicle = {
        ...target,
        isDefault: false,
        deletedAt: now,
        updatedAt: now,
        syncStatus: 'pending',
      };
      await db.vehicles.put(deletedVehicle);
      await enqueue('vehicles', deletedVehicle.id, 'delete', deletedVehicle);

      if (deleteLinkedRecords) {
        const [logs, entries, reminders] = await Promise.all([
          db.fuelLogs.where('vehicleId').equals(vehicleId).filter((l) => !l.deletedAt).toArray(),
          db.entries.where('vehicleId').equals(vehicleId).filter((e) => !e.deletedAt).toArray(),
          db.reminders.where('vehicleId').equals(vehicleId).filter((r) => !r.deletedAt).toArray(),
        ]);

        for (const l of logs) {
          const dl: FuelLog = { ...l, deletedAt: now, updatedAt: now, syncStatus: 'pending' };
          await db.fuelLogs.put(dl);
          await enqueue('fuelLogs', dl.id, 'delete', dl);
          deletedLinked++;
        }
        for (const e of entries) {
          const de: GenericEntry = { ...e, deletedAt: now, updatedAt: now, syncStatus: 'pending' };
          await db.entries.put(de);
          await enqueue('entries', de.id, 'delete', de);
          deletedLinked++;
        }
        for (const r of reminders) {
          const dr: Reminder = { ...r, deletedAt: now, updatedAt: now, syncStatus: 'pending' };
          await db.reminders.put(dr);
          await enqueue('reminders', dr.id, 'delete', dr);
          deletedLinked++;
        }
      }

      const settings = (await db.settings.get('app_settings')) ?? DEFAULT_SETTINGS;
      const remainingActive = await db.vehicles
        .filter((v) => !v.deletedAt && !v.isArchived)
        .toArray();

      if (settings.activeVehicleId === vehicleId || !remainingActive.some((v) => v.id === settings.activeVehicleId)) {
        const replacement = remainingActive.find((v) => v.isDefault) ?? remainingActive[0] ?? null;
        nextActiveVehicleId = replacement?.id ?? null;
        if (replacement && !replacement.isDefault) {
          const promoted: Vehicle = {
            ...replacement,
            isDefault: true,
            updatedAt: now,
            syncStatus: 'pending',
          };
          await db.vehicles.put(promoted);
          await enqueue('vehicles', promoted.id, 'upsert', promoted);
        }
        await db.settings.put({ ...settings, id: 'app_settings', activeVehicleId: nextActiveVehicleId });
      } else {
        nextActiveVehicleId = settings.activeVehicleId;
      }
    }
  );

  return { deletedLinked, nextActiveVehicleId };
}

export async function transferVehicleRecords(
  fromVehicleId: string,
  toVehicleId: string
): Promise<{ fuelLogs: number; entries: number; reminders: number }> {
  if (fromVehicleId === toVehicleId) {
    return { fuelLogs: 0, entries: 0, reminders: 0 };
  }
  const now = new Date().toISOString();
  let movedFuel = 0;
  let movedEntries = 0;
  let movedReminders = 0;

  await db.transaction(
    'rw',
    [db.vehicles, db.fuelLogs, db.entries, db.reminders, db.syncQueue],
    async () => {
      const [logs, entries, reminders] = await Promise.all([
        db.fuelLogs.where('vehicleId').equals(fromVehicleId).filter((l) => !l.deletedAt).toArray(),
        db.entries.where('vehicleId').equals(fromVehicleId).filter((e) => !e.deletedAt).toArray(),
        db.reminders.where('vehicleId').equals(fromVehicleId).filter((r) => !r.deletedAt).toArray(),
      ]);

      for (const l of logs) {
        const updated: FuelLog = {
          ...l,
          vehicleId: toVehicleId,
          updatedAt: now,
          syncStatus: 'pending',
        };
        await db.fuelLogs.put(updated);
        await enqueue('fuelLogs', updated.id, 'upsert', updated);
        movedFuel++;
      }

      for (const e of entries) {
        const updated: GenericEntry = {
          ...e,
          vehicleId: toVehicleId,
          updatedAt: now,
          syncStatus: 'pending',
        };
        await db.entries.put(updated);
        await enqueue('entries', updated.id, 'upsert', updated);
        movedEntries++;
      }

      for (const r of reminders) {
        const updated: Reminder = {
          ...r,
          vehicleId: toVehicleId,
          updatedAt: now,
          syncStatus: 'pending',
        };
        await db.reminders.put(updated);
        await enqueue('reminders', updated.id, 'upsert', updated);
        movedReminders++;
      }

      await recalculateVehicleOdometer(fromVehicleId);
      await recalculateVehicleOdometer(toVehicleId);
    }
  );

  return { fuelLogs: movedFuel, entries: movedEntries, reminders: movedReminders };
}

// ============================================================
// Phase 3: Customizable Catalogs CRUD, Toggle, Reorder & Delete
// ============================================================

export interface SaveCatalogItemInput {
  id?: string;
  kind: CatalogKind;
  name: string;
  color?: string;
  isActive?: boolean;
  sortOrder?: number;
}

export async function saveCatalogItem(input: SaveCatalogItemInput): Promise<CatalogItem> {
  const now = new Date().toISOString();
  const isEdit = Boolean(input.id);
  const id = input.id ?? createId('cat');
  let saved!: CatalogItem;

  await db.transaction('rw', [db.catalogs, db.syncQueue], async () => {
    const existing = isEdit ? await db.catalogs.get(id) : undefined;
    let sortOrder = input.sortOrder ?? existing?.sortOrder;

    if (sortOrder === undefined) {
      const sameKind = await db.catalogs
        .where('kind')
        .equals(input.kind)
        .filter((c) => !c.deletedAt)
        .toArray();
      const maxOrder = sameKind.reduce((m, c) => Math.max(m, c.sortOrder), 0);
      sortOrder = maxOrder + 1;
    }

    saved = {
      id,
      kind: existing?.kind ?? input.kind,
      name: input.name.trim(),
      color: input.color || existing?.color || '#006978',
      icon: existing?.icon,
      isActive: input.isActive ?? existing?.isActive ?? true,
      sortOrder,
      updatedAt: now,
      deletedAt: null,
      syncStatus: 'pending',
    };

    await db.catalogs.put(saved);
    await enqueue('catalogs', saved.id, 'upsert', saved);
  });

  return saved;
}

export async function toggleCatalogItemActive(id: string, isActive: boolean): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction('rw', [db.catalogs, db.syncQueue], async () => {
    const existing = await db.catalogs.get(id);
    if (!existing || existing.deletedAt) return;
    const updated: CatalogItem = {
      ...existing,
      isActive,
      updatedAt: now,
      syncStatus: 'pending',
    };
    await db.catalogs.put(updated);
    await enqueue('catalogs', updated.id, 'upsert', updated);
  });
}

export async function reorderCatalogItems(orderedIds: string[]): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction('rw', [db.catalogs, db.syncQueue], async () => {
    for (let i = 0; i < orderedIds.length; i++) {
      const item = await db.catalogs.get(orderedIds[i]);
      if (!item || item.deletedAt) continue;
      const nextOrder = i + 1;
      if (item.sortOrder !== nextOrder) {
        const updated: CatalogItem = {
          ...item,
          sortOrder: nextOrder,
          updatedAt: now,
          syncStatus: 'pending',
        };
        await db.catalogs.put(updated);
        await enqueue('catalogs', updated.id, 'upsert', updated);
      }
    }
  });
}

export async function softDeleteCatalogItem(id: string): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction('rw', [db.catalogs, db.syncQueue], async () => {
    const existing = await db.catalogs.get(id);
    if (!existing || existing.deletedAt) return;
    const deleted: CatalogItem = {
      ...existing,
      deletedAt: now,
      updatedAt: now,
      syncStatus: 'pending',
    };
    await db.catalogs.put(deleted);
    await enqueue('catalogs', deleted.id, 'delete', deleted);
  });
}

// ============================================================
// Bulk Import & Settings Helpers
// ============================================================

export interface BulkImportInput {
  vehicles?: Vehicle[];
  catalogs?: CatalogItem[];
  fuelLogs?: FuelLog[];
  entries?: GenericEntry[];
  reminders?: Reminder[];
}

export async function bulkImportRecords(input: BulkImportInput): Promise<{
  vehicles: number;
  catalogs: number;
  fuelLogs: number;
  entries: number;
  reminders: number;
}> {
  const now = new Date().toISOString();
  const vehicles = (input.vehicles ?? []).map((v) => ({
    ...v,
    updatedAt: v.updatedAt || now,
    deletedAt: null,
    syncStatus: 'pending' as const,
    isDemo: false,
  }));
  const catalogs = (input.catalogs ?? []).map((c) => ({
    ...c,
    updatedAt: c.updatedAt || now,
    deletedAt: null,
    syncStatus: 'pending' as const,
  }));
  const fuelLogs = (input.fuelLogs ?? []).map((f) => ({
    ...f,
    updatedAt: f.updatedAt || now,
    deletedAt: null,
    syncStatus: 'pending' as const,
    isDemo: false,
  }));
  const entries = (input.entries ?? []).map((e) => ({
    ...e,
    updatedAt: e.updatedAt || now,
    deletedAt: null,
    syncStatus: 'pending' as const,
    isDemo: false,
  }));
  const reminders = (input.reminders ?? []).map((r) => ({
    ...r,
    updatedAt: r.updatedAt || now,
    deletedAt: null,
    syncStatus: 'pending' as const,
    isDemo: false,
  }));

  const queueItems: SyncQueueItem[] = [];
  const pushQueue = (table: SyncTable, items: Array<{ id: string }>) => {
    for (const item of items) {
      queueItems.push({
        id: createId('sq'),
        table,
        recordId: item.id,
        operation: 'upsert',
        payload: item,
        createdAt: now,
        retries: 0,
        lastError: null,
      });
    }
  };

  pushQueue('vehicles', vehicles);
  pushQueue('catalogs', catalogs);
  pushQueue('fuelLogs', fuelLogs);
  pushQueue('entries', entries);
  pushQueue('reminders', reminders);

  await db.transaction(
    'rw',
    [db.vehicles, db.catalogs, db.fuelLogs, db.entries, db.reminders, db.syncQueue],
    async () => {
      if (vehicles.length > 0) await db.vehicles.bulkPut(vehicles);
      if (catalogs.length > 0) await db.catalogs.bulkPut(catalogs);
      if (fuelLogs.length > 0) await db.fuelLogs.bulkPut(fuelLogs);
      if (entries.length > 0) await db.entries.bulkPut(entries);
      if (reminders.length > 0) await db.reminders.bulkPut(reminders);
      if (queueItems.length > 0) await db.syncQueue.bulkPut(queueItems);

      const affectedVehicleIds = new Set<string>([
        ...vehicles.map((v) => v.id),
        ...fuelLogs.map((f) => f.vehicleId),
        ...entries.map((e) => e.vehicleId),
      ]);
      for (const vid of affectedVehicleIds) {
        await recalculateVehicleOdometer(vid);
      }
    }
  );

  return {
    vehicles: vehicles.length,
    catalogs: catalogs.length,
    fuelLogs: fuelLogs.length,
    entries: entries.length,
    reminders: reminders.length,
  };
}

export async function updateVehicleProfile(
  id: string,
  patch: Partial<
    Pick<
      Vehicle,
      | 'name'
      | 'brand'
      | 'model'
      | 'year'
      | 'plate'
      | 'tankCapacityL'
      | 'initialOdometerKm'
      | 'currentOdometerKm'
      | 'fuelTypeIds'
      | 'notes'
    >
  >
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

  await db.transaction('rw', [db.vehicles, db.fuelLogs, db.entries, db.syncQueue], async () => {
    await db.vehicles.put(updated);
    await enqueue('vehicles', updated.id, 'upsert', updated);
    if (patch.currentOdometerKm === undefined) {
      await recalculateVehicleOdometer(updated.id);
    }
  });

  return updated;
}

export async function updateSettings(
  patch: Partial<Omit<AppSettings, 'id' | 'syncConfig'>>
): Promise<AppSettings> {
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
