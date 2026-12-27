import { describe, expect, it } from 'vitest';
import { getDemoDataSummary, INITIAL_CATALOGS, isDemoRecord } from '../db/seed';
import { countCatalogUsage } from './catalogMeta';
import type { FuelLog, GenericEntry, Reminder, Vehicle } from '../types/models';

const demoVeh: Vehicle = {
  id: 'veh_demo_default',
  name: 'Demo Car',
  brand: 'Toyota',
  model: 'Corolla',
  fuelTypeIds: ['fuel_unleaded_95'],
  initialOdometerKm: 10000,
  currentOdometerKm: 11000,
  isDefault: true,
  isArchived: false,
  updatedAt: '2026-10-01T00:00:00.000Z',
  syncStatus: 'pending',
  isDemo: true,
};

const realVeh: Vehicle = {
  id: 'veh_pcx_125',
  name: 'Honda PCX 125',
  brand: 'Honda',
  model: 'PCX 125',
  fuelTypeIds: ['fuel_unleaded_95'],
  initialOdometerKm: 1000,
  currentOdometerKm: 2500,
  isDefault: false,
  isArchived: false,
  updatedAt: '2026-10-01T00:00:00.000Z',
  syncStatus: 'synced',
  isDemo: false,
};

describe('isDemoRecord & getDemoDataSummary', () => {
  it('detects both isDemo flag and *_demo_* IDs', () => {
    expect(isDemoRecord({ id: 'abc', isDemo: true })).toBe(true);
    expect(isDemoRecord({ id: 'fuel_demo_1', isDemo: false })).toBe(true);
    expect(isDemoRecord({ id: 'veh_pcx_125', isDemo: false })).toBe(false);
  });

  it('summarizes demo items and picks real vehicle (Honda PCX 125) as fallback', () => {
    const fuelLogs: FuelLog[] = [
      {
        id: 'fuel_demo_1',
        vehicleId: 'veh_demo_default',
        dateTime: '2026-10-01T10:00:00.000Z',
        odometerKm: 11000,
        fuelTypeId: 'fuel_unleaded_95',
        pricePerLiter: 1.8,
        liters: 30,
        totalCost: 54,
        isFullTank: true,
        updatedAt: '2026-10-01T10:00:00.000Z',
        syncStatus: 'pending',
        isDemo: true,
      },
    ];
    const reminders: Reminder[] = [
      {
        id: 'rem_demo_oil',
        vehicleId: 'veh_demo_default',
        title: 'Oil',
        isCompleted: false,
        updatedAt: '2026-10-01T10:00:00.000Z',
        syncStatus: 'pending',
        isDemo: true,
      },
    ];

    const summary = getDemoDataSummary([demoVeh, realVeh], fuelLogs, [], reminders);
    expect(summary.removableDemoVehicles).toHaveLength(1);
    expect(summary.demoFuelLogs).toHaveLength(1);
    expect(summary.demoReminders).toHaveLength(1);
    expect(summary.total).toBe(3);
    expect(summary.firstRealVehicle?.id).toBe('veh_pcx_125');
  });

  it('protects a demo vehicle if real records are attached to it', () => {
    const realLogOnDemoVeh: FuelLog = {
      id: 'fuel_real_1',
      vehicleId: 'veh_demo_default',
      dateTime: '2026-11-01T10:00:00.000Z',
      odometerKm: 11500,
      fuelTypeId: 'fuel_unleaded_95',
      pricePerLiter: 1.8,
      liters: 20,
      totalCost: 36,
      isFullTank: true,
      updatedAt: '2026-11-01T10:00:00.000Z',
      syncStatus: 'synced',
      isDemo: false,
    };

    const summary = getDemoDataSummary([demoVeh, realVeh], [realLogOnDemoVeh], [], []);
    expect(summary.protectedDemoVehicleIds).toEqual(['veh_demo_default']);
    expect(summary.removableDemoVehicles).toHaveLength(0);
    expect(summary.realRecordsOnDemoVehicles).toBe(1);
    expect(summary.hasAnyDemo).toBe(true);
  });
});

describe('countCatalogUsage', () => {
  it('counts usage across fuelLogs, entries, and vehicles', () => {
    const fuelItem = INITIAL_CATALOGS.find((c) => c.id === 'fuel_unleaded_95')!;
    const stationItem = INITIAL_CATALOGS.find((c) => c.id === 'st_shell')!;
    const expenseItem = INITIAL_CATALOGS.find((c) => c.id === 'exp_tolls')!;
    const pmItem = INITIAL_CATALOGS.find((c) => c.id === 'pm_card')!;

    const logs: FuelLog[] = [
      {
        id: 'f1',
        vehicleId: 'veh_pcx_125',
        dateTime: '2026-11-01T10:00:00.000Z',
        odometerKm: 2000,
        fuelTypeId: 'fuel_unleaded_95',
        pricePerLiter: 1.8,
        liters: 6,
        totalCost: 10.8,
        isFullTank: true,
        stationId: 'st_shell',
        paymentMethodId: 'pm_card',
        updatedAt: '2026-11-01T10:00:00.000Z',
        syncStatus: 'synced',
      },
    ];
    const entries: GenericEntry[] = [
      {
        id: 'e1',
        type: 'expense',
        vehicleId: 'veh_pcx_125',
        dateTime: '2026-11-02T10:00:00.000Z',
        amount: 5,
        categoryId: 'exp_tolls',
        paymentMethodId: 'pm_card',
        updatedAt: '2026-11-02T10:00:00.000Z',
        syncStatus: 'synced',
      },
    ];

    expect(countCatalogUsage(fuelItem, logs, entries, [realVeh])).toBe(2); // 1 log + 1 vehicle
    expect(countCatalogUsage(stationItem, logs, entries, [realVeh])).toBe(1);
    expect(countCatalogUsage(expenseItem, logs, entries, [realVeh])).toBe(1);
    expect(countCatalogUsage(pmItem, logs, entries, [realVeh])).toBe(2); // 1 log + 1 entry
  });
});
