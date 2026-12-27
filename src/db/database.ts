import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  CatalogItem,
  FuelLog,
  GenericEntry,
  Reminder,
  SyncQueueItem,
  Vehicle,
} from '../types/models';

export class MyDriivoDB extends Dexie {
  vehicles!: Table<Vehicle, string>;
  fuelLogs!: Table<FuelLog, string>;
  entries!: Table<GenericEntry, string>;
  reminders!: Table<Reminder, string>;
  catalogs!: Table<CatalogItem, string>;
  settings!: Table<AppSettings, string>;
  syncQueue!: Table<SyncQueueItem, string>;

  constructor() {
    super('my_driivo_db');

    this.version(1).stores({
      vehicles: 'id, isArchived, isDefault, updatedAt, syncStatus',
      fuelLogs: 'id, vehicleId, dateTime, odometerKm, fuelTypeId, updatedAt, syncStatus',
      entries: 'id, type, vehicleId, dateTime, odometerKm, updatedAt, syncStatus',
      reminders: 'id, vehicleId, isCompleted, dueDate, dueOdometerKm, updatedAt, syncStatus',
      catalogs: 'id, kind, isActive, sortOrder, updatedAt, syncStatus',
      settings: 'id',
      syncQueue: 'id, table, recordId, createdAt',
    });
  }
}

export const db = new MyDriivoDB();

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'app_settings',
  theme: 'system',
  activeVehicleId: null,
  currency: 'EUR',
  distanceUnit: 'km',
  syncConfig: {
    provider: 'none',
    scriptUrl: '',
    secretToken: '',
    autoSync: true,
    lastSyncAt: null,
    lastError: null,
  },
};
