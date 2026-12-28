import type {
  CatalogItem,
  FuelLog,
  GenericEntry,
  Reminder,
  SyncQueueItem,
  SyncTable,
  Vehicle,
} from '../types/models';
import { db, DEFAULT_SETTINGS } from './database';

function nowIso(): string {
  return new Date().toISOString();
}

function makeQueueId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `sq_${crypto.randomUUID()}`;
  }
  return `sq_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function monthsAgoIso(monthsAgo: number, day: number, hour = 18, minute = 15): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() - monthsAgo, day, hour, minute, 0);
  if (d > now) {
    d.setTime(now.getTime() - 2 * 60 * 60 * 1000);
  }
  return d.toISOString();
}

export function isDemoRecord(rec: { id: string; isDemo?: boolean }): boolean {
  return Boolean(rec.isDemo) || /demo/i.test(rec.id);
}

/**
 * Checks whether a sync queue entry or raw record belongs to demo data
 * (either `isDemo: true` or an id containing "demo", case-insensitive — including soft-deletes).
 */
export function isDemoSyncItem(recordId: string, payload: unknown): boolean {
  if (/demo/i.test(String(recordId || ''))) return true;
  if (payload && typeof payload === 'object') {
    const rec = payload as Record<string, unknown>;
    if (rec.isDemo === true) return true;
    if (typeof rec.id === 'string' && /demo/i.test(rec.id)) return true;
  }
  return false;
}

export interface DemoDataSummary {
  demoVehicles: Vehicle[];
  demoFuelLogs: FuelLog[];
  demoEntries: GenericEntry[];
  demoReminders: Reminder[];
  protectedDemoVehicleIds: string[];
  realRecordsOnDemoVehicles: number;
  removableDemoVehicles: Vehicle[];
  firstRealVehicle: Vehicle | null;
  total: number;
  hasAnyDemo: boolean;
}

export function getDemoDataSummary(
  vehicles: Vehicle[],
  fuelLogs: FuelLog[],
  entries: GenericEntry[],
  reminders: Reminder[]
): DemoDataSummary {
  const activeVehicles = vehicles.filter((v) => !v.deletedAt);
  const activeFuel = fuelLogs.filter((l) => !l.deletedAt);
  const activeEntries = entries.filter((e) => !e.deletedAt);
  const activeReminders = reminders.filter((r) => !r.deletedAt);

  const demoVehicles = activeVehicles.filter(isDemoRecord);
  const demoFuelLogs = activeFuel.filter(isDemoRecord);
  const demoEntries = activeEntries.filter(isDemoRecord);
  const demoReminders = activeReminders.filter(isDemoRecord);

  // Protect any demo vehicle that currently holds non-demo real records
  const protectedSet = new Set<string>();
  let realRecordsOnDemoVehicles = 0;
  const demoVehIds = new Set(demoVehicles.map((v) => v.id));

  for (const l of activeFuel) {
    if (!isDemoRecord(l) && demoVehIds.has(l.vehicleId)) {
      protectedSet.add(l.vehicleId);
      realRecordsOnDemoVehicles++;
    }
  }
  for (const e of activeEntries) {
    if (!isDemoRecord(e) && demoVehIds.has(e.vehicleId)) {
      protectedSet.add(e.vehicleId);
      realRecordsOnDemoVehicles++;
    }
  }
  for (const r of activeReminders) {
    if (!isDemoRecord(r) && demoVehIds.has(r.vehicleId)) {
      protectedSet.add(r.vehicleId);
      realRecordsOnDemoVehicles++;
    }
  }

  const removableDemoVehicles = demoVehicles.filter((v) => !protectedSet.has(v.id));
  const realActiveVehicles = activeVehicles.filter((v) => !isDemoRecord(v) && !v.isArchived);
  const firstRealVehicle =
    realActiveVehicles.find((v) => v.isDefault) ?? realActiveVehicles[0] ?? null;

  const total =
    removableDemoVehicles.length +
    demoFuelLogs.length +
    demoEntries.length +
    demoReminders.length;

  const hasAnyDemo =
    demoVehicles.length > 0 ||
    demoFuelLogs.length > 0 ||
    demoEntries.length > 0 ||
    demoReminders.length > 0;

  return {
    demoVehicles,
    demoFuelLogs,
    demoEntries,
    demoReminders,
    protectedDemoVehicleIds: Array.from(protectedSet),
    realRecordsOnDemoVehicles,
    removableDemoVehicles,
    firstRealVehicle,
    total,
    hasAnyDemo,
  };
}

export const INITIAL_CATALOGS: CatalogItem[] = [
  // Fuel types
  { id: 'fuel_unleaded_95', kind: 'fuel_type', name: 'Αμόλυβδη 95', color: '#F57C00', isActive: true, sortOrder: 1, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'fuel_unleaded_100', kind: 'fuel_type', name: 'Αμόλυβδη 100', color: '#FB8C00', isActive: true, sortOrder: 2, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'fuel_diesel', kind: 'fuel_type', name: 'Diesel', color: '#455A64', isActive: true, sortOrder: 3, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'fuel_lpg', kind: 'fuel_type', name: 'LPG (Υγραέριο)', color: '#00897B', isActive: true, sortOrder: 4, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },

  // Stations (Greek market defaults)
  { id: 'st_shell', kind: 'station', name: 'Shell', color: '#FFB300', isActive: true, sortOrder: 1, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'st_bp', kind: 'station', name: 'BP', color: '#43A047', isActive: true, sortOrder: 2, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'st_eko', kind: 'station', name: 'ΕΚΟ', color: '#1E88E5', isActive: true, sortOrder: 3, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'st_aegean', kind: 'station', name: 'Aegean', color: '#0288D1', isActive: true, sortOrder: 4, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'st_avin', kind: 'station', name: 'AVIN', color: '#D32F2F', isActive: true, sortOrder: 5, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'st_elin', kind: 'station', name: 'Ελίν', color: '#1565C0', isActive: true, sortOrder: 6, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },

  // Payment methods
  { id: 'pm_card', kind: 'payment_method', name: 'Κάρτα', color: '#1E88E5', isActive: true, sortOrder: 1, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'pm_cash', kind: 'payment_method', name: 'Μετρητά', color: '#2E7D32', isActive: true, sortOrder: 2, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'pm_apple_google_pay', kind: 'payment_method', name: 'Google / Apple Pay', color: '#546E7A', isActive: true, sortOrder: 3, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },

  // Expense categories (Phase 2)
  { id: 'exp_tolls', kind: 'expense_type', name: 'Διόδια', color: '#E53935', isActive: true, sortOrder: 1, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'exp_parking', kind: 'expense_type', name: 'Πάρκινγκ', color: '#D81B60', isActive: true, sortOrder: 2, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'exp_insurance', kind: 'expense_type', name: 'Ασφάλεια', color: '#8E24AA', isActive: true, sortOrder: 3, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'exp_road_tax', kind: 'expense_type', name: 'Τέλη κυκλοφορίας', color: '#5E35B1', isActive: true, sortOrder: 4, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'exp_wash', kind: 'expense_type', name: 'Πλύσιμο / Καθαρισμός', color: '#039BE5', isActive: true, sortOrder: 5, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'exp_fine', kind: 'expense_type', name: 'Πρόστιμο', color: '#C62828', isActive: true, sortOrder: 6, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'exp_accessories', kind: 'expense_type', name: 'Αξεσουάρ', color: '#FB8C00', isActive: true, sortOrder: 7, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'exp_other', kind: 'expense_type', name: 'Άλλη δαπάνη', color: '#757575', isActive: true, sortOrder: 8, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },

  // Service types (Phase 2)
  { id: 'srv_oil', kind: 'service_type', name: 'Αλλαγή λαδιών', color: '#6D4C41', isActive: true, sortOrder: 1, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'srv_regular', kind: 'service_type', name: 'Τακτικό σέρβις', color: '#5D4037', isActive: true, sortOrder: 2, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'srv_tires', kind: 'service_type', name: 'Ελαστικά / Ζυγοστάθμιση', color: '#455A64', isActive: true, sortOrder: 3, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'srv_brakes', kind: 'service_type', name: 'Φρένα', color: '#BF360C', isActive: true, sortOrder: 4, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'srv_battery', kind: 'service_type', name: 'Μπαταρία', color: '#F57C00', isActive: true, sortOrder: 5, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'srv_kteo', kind: 'service_type', name: 'ΚΤΕΟ / Κάρτα καυσαερίων', color: '#006978', isActive: true, sortOrder: 6, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'srv_mechanical', kind: 'service_type', name: 'Μηχανική επισκευή', color: '#8D6E63', isActive: true, sortOrder: 7, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'srv_electrical', kind: 'service_type', name: 'Ηλεκτρολογικά', color: '#1976D2', isActive: true, sortOrder: 8, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'srv_other', kind: 'service_type', name: 'Άλλη επισκευή', color: '#757575', isActive: true, sortOrder: 9, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },

  // Workshops (Phase 2)
  { id: 'ws_authorized', kind: 'workshop', name: 'Εξουσιοδοτημένο συνεργείο', color: '#6D4C41', isActive: true, sortOrder: 1, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'ws_general', kind: 'workshop', name: 'Γενικό συνεργείο', color: '#546E7A', isActive: true, sortOrder: 2, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'ws_tires', kind: 'workshop', name: 'Βουλκανιζατέρ', color: '#455A64', isActive: true, sortOrder: 3, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'ws_electric', kind: 'workshop', name: 'Ηλεκτρολόγος', color: '#1E88E5', isActive: true, sortOrder: 4, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'ws_bodyshop', kind: 'workshop', name: 'Φανοποιείο', color: '#8D6E63', isActive: true, sortOrder: 5, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },

  // Income types (Phase 2)
  { id: 'inc_reimbursement', kind: 'income_type', name: 'Επιστροφή εξόδων', color: '#2E7D32', isActive: true, sortOrder: 1, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'inc_mileage', kind: 'income_type', name: 'Αποζημίωση χιλιομέτρων', color: '#388E3C', isActive: true, sortOrder: 2, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'inc_ride', kind: 'income_type', name: 'Δρομολόγιο / Μεταφορά', color: '#00897B', isActive: true, sortOrder: 3, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'inc_subsidy', kind: 'income_type', name: 'Επιδότηση', color: '#43A047', isActive: true, sortOrder: 4, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
  { id: 'inc_other', kind: 'income_type', name: 'Άλλο έσοδο', color: '#66BB6A', isActive: true, sortOrder: 5, updatedAt: '2026-01-01T00:00:00.000Z', syncStatus: 'synced' },
];

export const DEMO_VEHICLE_ID = 'veh_demo_default';

export function buildDemoVehicle(): Vehicle {
  return {
    id: DEMO_VEHICLE_ID,
    name: 'Το Αυτοκίνητό μου',
    brand: 'Toyota',
    model: 'Corolla Hybrid',
    year: 2022,
    plate: 'ΙΚΖ-4820',
    fuelTypeIds: ['fuel_unleaded_95', 'fuel_unleaded_100'],
    tankCapacityL: 43,
    initialOdometerKm: 41200,
    currentOdometerKm: 45120,
    isDefault: true,
    isArchived: false,
    notes: 'Παράδειγμα οχήματος — μπορείτε να το επεξεργαστείτε ή να διαγράψετε τα demo δεδομένα.',
    updatedAt: nowIso(),
    syncStatus: 'pending',
    isDemo: true,
  };
}

export function buildDemoFuelLogs(vehicleId: string): FuelLog[] {
  const ts = nowIso();
  const rows: Array<Omit<FuelLog, 'vehicleId' | 'updatedAt' | 'syncStatus' | 'isDemo'>> = [
    {
      id: 'fuel_demo_1',
      dateTime: monthsAgoIso(2, 4, 17, 40),
      odometerKm: 41850,
      fuelTypeId: 'fuel_unleaded_95',
      pricePerLiter: 1.819,
      liters: 34.5,
      totalCost: 62.76,
      isFullTank: true,
      stationId: 'st_shell',
      driver: 'Κώστας',
      paymentMethodId: 'pm_card',
      notes: 'Γέμισμα πριν από ταξίδι',
    },
    {
      id: 'fuel_demo_2',
      dateTime: monthsAgoIso(2, 19, 9, 15),
      odometerKm: 42490,
      fuelTypeId: 'fuel_unleaded_95',
      pricePerLiter: 1.799,
      liters: 35.8,
      totalCost: 64.4,
      isFullTank: true,
      stationId: 'st_eko',
      driver: 'Κώστας',
      paymentMethodId: 'pm_card',
      notes: 'Εντός πόλης + Αττική Οδός',
    },
    {
      id: 'fuel_demo_3',
      dateTime: monthsAgoIso(1, 5, 19, 25),
      odometerKm: 43010,
      fuelTypeId: 'fuel_unleaded_95',
      pricePerLiter: 1.785,
      liters: 20.0,
      totalCost: 35.7,
      isFullTank: false,
      stationId: 'st_aegean',
      driver: 'Κώστας',
      paymentMethodId: 'pm_cash',
      notes: 'Μερικός ανεφοδιασμός',
    },
    {
      id: 'fuel_demo_4',
      dateTime: monthsAgoIso(1, 14, 12, 10),
      odometerKm: 43310,
      fuelTypeId: 'fuel_unleaded_95',
      pricePerLiter: 1.795,
      liters: 22.9,
      totalCost: 41.11,
      isFullTank: true,
      stationId: 'st_shell',
      driver: 'Κώστας',
      paymentMethodId: 'pm_apple_google_pay',
      notes: 'Ολοκλήρωση κύκλου δεξαμενής',
    },
    {
      id: 'fuel_demo_5',
      dateTime: monthsAgoIso(1, 27, 20, 5),
      odometerKm: 43990,
      fuelTypeId: 'fuel_unleaded_100',
      pricePerLiter: 1.989,
      liters: 34.8,
      totalCost: 69.22,
      isFullTank: true,
      stationId: 'st_bp',
      driver: 'Κώστας',
      paymentMethodId: 'pm_card',
      notes: 'Δοκιμή Αμόλυβδης 100',
    },
    {
      id: 'fuel_demo_6',
      dateTime: monthsAgoIso(0, 8, 18, 45),
      odometerKm: 44620,
      fuelTypeId: 'fuel_unleaded_95',
      pricePerLiter: 1.769,
      liters: 31.1,
      totalCost: 55.02,
      isFullTank: true,
      stationId: 'st_eko',
      driver: 'Κώστας',
      paymentMethodId: 'pm_card',
      notes: 'Πολύ καλή κατανάλωση!',
    },
    {
      id: 'fuel_demo_7',
      dateTime: monthsAgoIso(0, 20, 8, 50),
      odometerKm: 45120,
      fuelTypeId: 'fuel_unleaded_95',
      pricePerLiter: 1.779,
      liters: 24.4,
      totalCost: 43.41,
      isFullTank: true,
      stationId: 'st_shell',
      driver: 'Κώστας',
      paymentMethodId: 'pm_card',
      notes: 'Καθημερινές διαδρομές',
    },
  ];

  return rows.map((r) => ({
    ...r,
    vehicleId,
    updatedAt: ts,
    syncStatus: 'pending',
    isDemo: true,
  }));
}

export function buildDemoEntries(vehicleId: string): GenericEntry[] {
  const ts = nowIso();
  const rows: Array<Omit<GenericEntry, 'vehicleId' | 'updatedAt' | 'syncStatus' | 'isDemo'>> = [
    {
      id: 'ent_demo_exp_1',
      type: 'expense',
      dateTime: monthsAgoIso(2, 6, 11, 20),
      odometerKm: 41980,
      amount: 14.8,
      categoryId: 'exp_tolls',
      paymentMethodId: 'pm_card',
      driver: 'Κώστας',
      notes: 'Διόδια Αθηνών–Κορίνθου μετ’ επιστροφής',
      metadata: { place: 'Ολυμπία Οδός' },
    },
    {
      id: 'ent_demo_srv_1',
      type: 'service',
      dateTime: monthsAgoIso(1, 18, 10, 0),
      odometerKm: 43450,
      amount: 145.0,
      categoryId: 'srv_regular',
      vendorId: 'ws_authorized',
      paymentMethodId: 'pm_card',
      driver: 'Κώστας',
      notes: 'Λάδια, φίλτρο λαδιού, φίλτρο καμπίνας & έλεγχος υβριδικού',
      metadata: { workshopName: 'Toyota Service', parts: 'Φίλτρα & 5W-30' },
    },
    {
      id: 'ent_demo_inc_1',
      type: 'income',
      dateTime: monthsAgoIso(1, 22, 16, 30),
      odometerKm: 43720,
      amount: 85.0,
      categoryId: 'inc_mileage',
      paymentMethodId: 'pm_card',
      driver: 'Κώστας',
      notes: 'Εταιρική αποζημίωση εκτός έδρας μετακίνησης',
      metadata: { source: 'Εργοδότης' },
    },
    {
      id: 'ent_demo_trip_1',
      type: 'trip',
      dateTime: monthsAgoIso(0, 12, 8, 15),
      odometerKm: 44840,
      driver: 'Κώστας',
      notes: 'Επαγγελματική συνάντηση',
      metadata: {
        origin: 'Αθήνα',
        destination: 'Χαλκίδα',
        startOdometerKm: 44680,
        endOdometerKm: 44840,
        distanceKm: 160,
        purpose: 'business',
      },
    },
    {
      id: 'ent_demo_exp_2',
      type: 'expense',
      dateTime: monthsAgoIso(0, 16, 14, 0),
      odometerKm: 44960,
      amount: 18.0,
      categoryId: 'exp_wash',
      paymentMethodId: 'pm_cash',
      driver: 'Κώστας',
      notes: 'Μέσα–έξω καθαρισμός',
      metadata: { place: 'Auto Spa' },
    },
  ];

  return rows.map((r) => ({
    ...r,
    vehicleId,
    updatedAt: ts,
    syncStatus: 'pending',
    isDemo: true,
  }));
}

export function buildDemoReminders(vehicleId: string): Reminder[] {
  const ts = nowIso();
  const inTwoWeeks = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  return [
    {
      id: 'rem_demo_oil',
      vehicleId,
      title: 'Αλλαγή λαδιών',
      templateKey: 'oil_change',
      dueOdometerKm: 46500,
      repeatEveryKm: 10000,
      isCompleted: false,
      notes: '5W-30 συνθετικό + φίλτρο λαδιού',
      updatedAt: ts,
      syncStatus: 'pending',
      isDemo: true,
    },
    {
      id: 'rem_demo_kteo',
      vehicleId,
      title: 'Έλεγχος ΚΤΕΟ',
      templateKey: 'kteo',
      dueDate: inTwoWeeks,
      repeatEveryMonths: 24,
      isCompleted: false,
      notes: 'Κλείσιμο ραντεβού & κάρτα καυσαερίων',
      updatedAt: ts,
      syncStatus: 'pending',
      isDemo: true,
    },
  ];
}

let seedPromise: Promise<void> | null = null;

export function ensureDatabaseSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      await db.transaction(
        'rw',
        [db.catalogs, db.vehicles, db.fuelLogs, db.entries, db.reminders, db.settings],
        async () => {
          // Incrementally add any new default catalog items (safe for Phase 1/2 upgrades)
          const existingCatalogIds = new Set(await db.catalogs.toCollection().primaryKeys());
          const missingCatalogs = INITIAL_CATALOGS.filter((c) => !existingCatalogIds.has(c.id));
          if (missingCatalogs.length > 0) {
            await db.catalogs.bulkPut(missingCatalogs);
          }

          const settings = await db.settings.get('app_settings');
          const vehicleCount = await db.vehicles.count();

          if (vehicleCount === 0) {
            const demoVehicle = buildDemoVehicle();
            await db.vehicles.put(demoVehicle);
            await db.fuelLogs.bulkPut(buildDemoFuelLogs(demoVehicle.id));
            await db.entries.bulkPut(buildDemoEntries(demoVehicle.id));
            await db.reminders.bulkPut(buildDemoReminders(demoVehicle.id));

            await db.settings.put({
              ...DEFAULT_SETTINGS,
              ...(settings ?? {}),
              id: 'app_settings',
              activeVehicleId: demoVehicle.id,
            });
          } else if (!settings) {
            const first = await db.vehicles.filter((v) => !v.deletedAt && !v.isArchived).first();
            await db.settings.put({
              ...DEFAULT_SETTINGS,
              activeVehicleId: first?.id ?? null,
            });
          }
        }
      );
    })();
  }
  return seedPromise;
}

export interface ClearDemoResult {
  deletedVehicles: number;
  deletedFuelLogs: number;
  deletedEntries: number;
  deletedReminders: number;
  totalDeleted: number;
  nextActiveVehicleId: string | null;
}

/**
 * Safely soft-deletes all demo records (isDemo: true or *_demo_* IDs) and enqueues
 * deletions to syncQueue for Google Sheets sync. Protects any demo vehicle that has
 * real non-demo records attached, and switches active/default vehicle to the first
 * real active vehicle (e.g., Honda PCX 125) when needed.
 */
export async function clearAllDemoData(options?: {
  includeProtectedDemoVehicles?: boolean;
}): Promise<ClearDemoResult> {
  const includeProtected = Boolean(options?.includeProtectedDemoVehicles);
  return db.transaction(
    'rw',
    [db.vehicles, db.fuelLogs, db.entries, db.reminders, db.settings, db.syncQueue],
    async () => {
      const [allVehicles, allFuel, allEntries, allReminders, settings] = await Promise.all([
        db.vehicles.toArray(),
        db.fuelLogs.toArray(),
        db.entries.toArray(),
        db.reminders.toArray(),
        db.settings.get('app_settings'),
      ]);

      const summary = getDemoDataSummary(allVehicles, allFuel, allEntries, allReminders);
      const ts = nowIso();
      const queueItems: SyncQueueItem[] = [];

      const pushQueue = (table: SyncTable, operation: 'upsert' | 'delete', rec: { id: string; isDemo?: boolean }) => {
        // Never enqueue demo records (even soft-deletes) for Google Sheets push
        if (isDemoSyncItem(rec.id, rec)) return;
        queueItems.push({
          id: makeQueueId(),
          table,
          recordId: rec.id,
          operation,
          payload: rec,
          createdAt: ts,
          retries: 0,
          lastError: null,
        });
      };

      const vehiclesToRemove = includeProtected
        ? summary.demoVehicles
        : summary.removableDemoVehicles;
      const removedVehIds = new Set(vehiclesToRemove.map((v) => v.id));

      const fuelToDelete = includeProtected
        ? allFuel.filter((l) => !l.deletedAt && (isDemoRecord(l) || removedVehIds.has(l.vehicleId)))
        : summary.demoFuelLogs;

      const entriesToDelete = includeProtected
        ? allEntries.filter(
            (e) => !e.deletedAt && (isDemoRecord(e) || removedVehIds.has(e.vehicleId))
          )
        : summary.demoEntries;

      const remindersToDelete = includeProtected
        ? allReminders.filter(
            (r) => !r.deletedAt && (isDemoRecord(r) || removedVehIds.has(r.vehicleId))
          )
        : summary.demoReminders;

      if (fuelToDelete.length > 0) {
        const deleted = fuelToDelete.map((l) => ({
          ...l,
          deletedAt: ts,
          updatedAt: ts,
          syncStatus: 'pending' as const,
        }));
        await db.fuelLogs.bulkPut(deleted);
        deleted.forEach((d) => pushQueue('fuelLogs', 'delete', d));
      }

      if (entriesToDelete.length > 0) {
        const deleted = entriesToDelete.map((e) => ({
          ...e,
          deletedAt: ts,
          updatedAt: ts,
          syncStatus: 'pending' as const,
        }));
        await db.entries.bulkPut(deleted);
        deleted.forEach((d) => pushQueue('entries', 'delete', d));
      }

      if (remindersToDelete.length > 0) {
        const deleted = remindersToDelete.map((r) => ({
          ...r,
          deletedAt: ts,
          updatedAt: ts,
          syncStatus: 'pending' as const,
        }));
        await db.reminders.bulkPut(deleted);
        deleted.forEach((d) => pushQueue('reminders', 'delete', d));
      }

      if (vehiclesToRemove.length > 0) {
        const deletedVehs = vehiclesToRemove.map((v) => ({
          ...v,
          isDefault: false,
          deletedAt: ts,
          updatedAt: ts,
          syncStatus: 'pending' as const,
        }));
        await db.vehicles.bulkPut(deletedVehs);
        deletedVehs.forEach((v) => pushQueue('vehicles', 'delete', v));
      }

      // Update remaining active vehicles (clear isDemo flag on protected ones & recalculate odometer)
      const remainingVehicles = await db.vehicles.filter((v) => !v.deletedAt).toArray();
      const remainingActive = remainingVehicles.filter((v) => !v.isArchived);

      for (const v of remainingVehicles) {
        const [remLogs, remEntries] = await Promise.all([
          db.fuelLogs
            .where('vehicleId')
            .equals(v.id)
            .filter((l) => !l.deletedAt)
            .toArray(),
          db.entries
            .where('vehicleId')
            .equals(v.id)
            .filter((e) => !e.deletedAt && typeof e.odometerKm === 'number')
            .toArray(),
        ]);
        const maxLogOdo = remLogs.reduce((m, l) => Math.max(m, l.odometerKm), v.initialOdometerKm);
        const maxOdo = remEntries.reduce((m, e) => Math.max(m, e.odometerKm ?? 0), maxLogOdo);

        if (maxOdo !== v.currentOdometerKm || v.isDemo) {
          const updated: Vehicle = {
            ...v,
            currentOdometerKm: maxOdo,
            isDemo: false,
            updatedAt: ts,
            syncStatus: 'pending',
          };
          await db.vehicles.put(updated);
          pushQueue('vehicles', 'upsert', updated);
        }
      }

      // Ensure an active & default vehicle is selected (e.g. Honda PCX 125)
      const currentActiveId = settings?.activeVehicleId ?? null;
      let nextActiveVehicleId =
        currentActiveId && !removedVehIds.has(currentActiveId) ? currentActiveId : null;

      if (!nextActiveVehicleId) {
        const preferred =
          summary.firstRealVehicle ??
          remainingActive.find((v) => v.isDefault) ??
          remainingActive[0] ??
          null;
        nextActiveVehicleId = preferred?.id ?? null;
      }

      if (nextActiveVehicleId) {
        const hasDefault = remainingActive.some((v) => v.isDefault);
        if (!hasDefault) {
          const target = await db.vehicles.get(nextActiveVehicleId);
          if (target && !target.deletedAt) {
            const promoted: Vehicle = {
              ...target,
              isDefault: true,
              updatedAt: ts,
              syncStatus: 'pending',
            };
            await db.vehicles.put(promoted);
            pushQueue('vehicles', 'upsert', promoted);
          }
        }
      }

      await db.settings.put({
        ...DEFAULT_SETTINGS,
        ...(settings ?? {}),
        id: 'app_settings',
        activeVehicleId: nextActiveVehicleId,
      });

      if (queueItems.length > 0) {
        await db.syncQueue.bulkPut(queueItems);
      }

      const totalDeleted =
        vehiclesToRemove.length +
        fuelToDelete.length +
        entriesToDelete.length +
        remindersToDelete.length;

      return {
        deletedVehicles: vehiclesToRemove.length,
        deletedFuelLogs: fuelToDelete.length,
        deletedEntries: entriesToDelete.length,
        deletedReminders: remindersToDelete.length,
        totalDeleted,
        nextActiveVehicleId,
      };
    }
  );
}

export async function clearDemoEntries(): Promise<number> {
  const res = await clearAllDemoData();
  return res.totalDeleted;
}
