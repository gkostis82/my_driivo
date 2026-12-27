export type ThemeMode = 'light' | 'dark' | 'system';

export type SyncStatus = 'synced' | 'pending' | 'error';

export type SyncTable = 'vehicles' | 'fuelLogs' | 'entries' | 'reminders' | 'catalogs';

export type SyncOperation = 'upsert' | 'delete';

export type EntryType =
  | 'expense'
  | 'income'
  | 'service'
  | 'trip'
  | 'odometer'
  | 'checklist';

export type CatalogKind =
  | 'fuel_type'
  | 'station'
  | 'workshop'
  | 'service_type'
  | 'expense_type'
  | 'income_type'
  | 'payment_method';

export type ReminderTemplateKey =
  | 'oil_change'
  | 'service'
  | 'tires'
  | 'insurance'
  | 'road_tax'
  | 'kteo';

export interface BaseEntity {
  id: string;
  updatedAt: string;
  deletedAt?: string | null;
  syncStatus: SyncStatus;
  isDemo?: boolean;
}

export interface Vehicle extends BaseEntity {
  name: string;
  brand: string;
  model: string;
  year?: number;
  plate?: string;
  fuelTypeIds: string[];
  tankCapacityL?: number;
  initialOdometerKm: number;
  currentOdometerKm: number;
  isDefault: boolean;
  isArchived: boolean;
  notes?: string;
}

export interface FuelLog extends BaseEntity {
  vehicleId: string;
  dateTime: string; // ISO string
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
  // Derived / cached values recomputed on read/save
  distanceSincePrevKm?: number | null;
  consumptionLPer100km?: number | null;
}

export interface GenericEntry extends BaseEntity {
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

export interface Reminder extends BaseEntity {
  vehicleId: string;
  title: string;
  templateKey?: ReminderTemplateKey;
  dueOdometerKm?: number;
  dueDate?: string; // ISO date
  repeatEveryKm?: number;
  repeatEveryMonths?: number;
  isCompleted: boolean;
  completedAt?: string | null;
  notes?: string;
}

export interface CatalogItem extends BaseEntity {
  kind: CatalogKind;
  name: string;
  color?: string;
  icon?: string;
  isActive: boolean;
  sortOrder: number;
}

export interface SyncConfig {
  provider: 'none' | 'google_sheets';
  scriptUrl: string;
  secretToken: string;
  autoSync: boolean;
  lastSyncAt?: string | null;
  lastError?: string | null;
}

export interface AppSettings {
  id: 'app_settings';
  theme: ThemeMode;
  activeVehicleId: string | null;
  currency: 'EUR';
  distanceUnit: 'km';
  syncConfig: SyncConfig;
}

export interface SyncQueueItem {
  id: string;
  table: SyncTable;
  recordId: string;
  operation: SyncOperation;
  payload: unknown;
  createdAt: string;
  retries: number;
  lastError?: string | null;
}

export interface EnrichedFuelLog extends FuelLog {
  computedDistanceKm: number | null;
  computedConsumptionL100: number | null;
  costPerKm: number | null;
}

export interface MonthlyFuelSummary {
  monthKey: string; // YYYY-MM
  label: string; // π.χ. Δεκέμβριος 2026
  totalCost: number;
  totalLiters: number;
  totalDistanceKm: number;
  refuelCount: number;
  avgPricePerLiter: number | null;
  avgConsumptionL100: number | null;
  distancePerDay: number | null;
  daysCovered: number;
  // Comparison with immediately previous month that has consumption data
  efficiencyDeltaL100: number | null; // negative = better (lower consumption)
  efficiencyDeltaPct: number | null; // negative = better
  previousMonthLabel: string | null;
  entries: EnrichedFuelLog[];
}

export interface NextRefuelEstimate {
  estimatedDays: number | null;
  estimatedKmRemaining: number | null;
  estimatedNextOdometerKm: number | null;
  avgConsumptionL100: number | null;
  avgKmPerDay: number | null;
  avgTankRangeKm: number | null;
  progressPct: number; // 0..100 since last full tank
}
