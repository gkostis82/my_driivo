import type { CatalogItem, FuelLog, Reminder, Vehicle } from '../types/models';
import { db, DEFAULT_SETTINGS } from './database';

function nowIso(): string {
  return new Date().toISOString();
}

function monthsAgoIso(monthsAgo: number, day: number, hour = 18, minute = 15): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() - monthsAgo, day, hour, minute, 0);
  // Clamp to today if date landed in the future
  if (d > now) {
    d.setTime(now.getTime() - 2 * 60 * 60 * 1000);
  }
  return d.toISOString();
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
        [db.catalogs, db.vehicles, db.fuelLogs, db.reminders, db.settings],
        async () => {
          const catalogCount = await db.catalogs.count();
          if (catalogCount === 0) {
            await db.catalogs.bulkPut(INITIAL_CATALOGS);
          }

          const settings = await db.settings.get('app_settings');
          const vehicleCount = await db.vehicles.count();

          if (vehicleCount === 0) {
            const demoVehicle = buildDemoVehicle();
            await db.vehicles.put(demoVehicle);
            await db.fuelLogs.bulkPut(buildDemoFuelLogs(demoVehicle.id));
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

export async function clearDemoEntries(): Promise<number> {
  return db.transaction('rw', [db.fuelLogs, db.reminders, db.vehicles], async () => {
    const demoLogs = await db.fuelLogs.filter((l) => Boolean(l.isDemo)).toArray();
    const demoRems = await db.reminders.filter((r) => Boolean(r.isDemo)).toArray();
    const ts = nowIso();

    if (demoLogs.length > 0) {
      await db.fuelLogs.bulkPut(
        demoLogs.map((l) => ({ ...l, deletedAt: ts, updatedAt: ts, syncStatus: 'pending' }))
      );
    }
    if (demoRems.length > 0) {
      await db.reminders.bulkPut(
        demoRems.map((r) => ({ ...r, deletedAt: ts, updatedAt: ts, syncStatus: 'pending' }))
      );
    }

    // Recalculate current odometer on affected vehicles
    const vehicles = await db.vehicles.toArray();
    for (const v of vehicles) {
      const remaining = await db.fuelLogs
        .where('vehicleId')
        .equals(v.id)
        .filter((l) => !l.deletedAt)
        .toArray();
      const maxOdo = remaining.reduce(
        (max, l) => Math.max(max, l.odometerKm),
        v.initialOdometerKm
      );
      await db.vehicles.put({
        ...v,
        currentOdometerKm: maxOdo,
        isDemo: false,
        updatedAt: ts,
        syncStatus: 'pending',
      });
    }

    return demoLogs.length + demoRems.length;
  });
}
