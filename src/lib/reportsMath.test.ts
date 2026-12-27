import { describe, expect, it } from 'vitest';
import { computeReportData, resolveDateRange } from './reportsMath';
import { INITIAL_CATALOGS } from '../db/seed';
import type { FuelLog, GenericEntry, Vehicle } from '../types/models';

const sampleVehicle: Vehicle = {
  id: 'v1',
  name: 'Corolla',
  brand: 'Toyota',
  model: 'Corolla',
  fuelTypeIds: ['fuel_unleaded_95'],
  initialOdometerKm: 10000,
  currentOdometerKm: 11200,
  isDefault: true,
  isArchived: false,
  updatedAt: '2026-12-01T10:00:00.000Z',
  syncStatus: 'synced',
};

const sampleFuelLogs: FuelLog[] = [
  {
    id: 'f1',
    vehicleId: 'v1',
    dateTime: '2026-10-05T10:00:00.000Z',
    odometerKm: 10000,
    fuelTypeId: 'fuel_unleaded_95',
    pricePerLiter: 1.8,
    liters: 30,
    totalCost: 54,
    isFullTank: true,
    stationId: 'st_shell',
    updatedAt: '2026-10-05T10:00:00.000Z',
    syncStatus: 'synced',
  },
  {
    id: 'f2',
    vehicleId: 'v1',
    dateTime: '2026-11-05T10:00:00.000Z',
    odometerKm: 11000,
    fuelTypeId: 'fuel_unleaded_95',
    pricePerLiter: 1.85,
    liters: 40,
    totalCost: 74,
    isFullTank: true,
    stationId: 'st_eko',
    updatedAt: '2026-11-05T10:00:00.000Z',
    syncStatus: 'synced',
  },
];

const sampleEntries: GenericEntry[] = [
  {
    id: 'e1',
    type: 'expense',
    vehicleId: 'v1',
    dateTime: '2026-10-12T10:00:00.000Z',
    odometerKm: 10300,
    amount: 22,
    categoryId: 'exp_tolls',
    updatedAt: '2026-10-12T10:00:00.000Z',
    syncStatus: 'synced',
  },
  {
    id: 'e2',
    type: 'service',
    vehicleId: 'v1',
    dateTime: '2026-11-10T10:00:00.000Z',
    odometerKm: 11050,
    amount: 150,
    categoryId: 'srv_oil',
    updatedAt: '2026-11-10T10:00:00.000Z',
    syncStatus: 'synced',
  },
  {
    id: 'e3',
    type: 'income',
    vehicleId: 'v1',
    dateTime: '2026-11-15T10:00:00.000Z',
    odometerKm: 11100,
    amount: 100,
    categoryId: 'inc_mileage',
    updatedAt: '2026-11-15T10:00:00.000Z',
    syncStatus: 'synced',
  },
  {
    id: 'e4',
    type: 'trip',
    vehicleId: 'v1',
    dateTime: '2026-11-20T10:00:00.000Z',
    odometerKm: 11200,
    metadata: {
      origin: 'Αθήνα',
      destination: 'Πάτρα',
      startOdometerKm: 11000,
      endOdometerKm: 11200,
      distanceKm: 200,
      purpose: 'business',
    },
    updatedAt: '2026-11-20T10:00:00.000Z',
    syncStatus: 'synced',
  },
];

describe('reportsMath', () => {
  it('computes general KPIs, monthly series, donut slices, and odometer progression', () => {
    const res = computeReportData({
      tab: 'general',
      fuelLogs: sampleFuelLogs,
      entries: sampleEntries,
      catalogs: INITIAL_CATALOGS,
      from: null,
      to: null,
      vehicle: sampleVehicle,
    });

    expect(res.totalEntriesCount).toBe(6);
    // Total cost = 54 + 74 (fuel) + 22 (expense) + 150 (service) = 300
    expect(res.costKpi.total).toBe(300);
    expect(res.incomeKpi.total).toBe(100);
    expect(res.balanceKpi.total).toBe(-200);
    // Distance = 11200 - 10000 = 1200 km
    expect(res.distanceKpi.total).toBe(1200);
    expect(res.costKpi.perKm).toBe(0.25);

    expect(res.monthlySeries).toHaveLength(2);
    expect(res.monthlySeries[0].monthKey).toBe('2026-10');
    expect(res.monthlySeries[0].fuel).toBe(54);
    expect(res.monthlySeries[0].expense).toBe(22);
    expect(res.monthlySeries[1].monthKey).toBe('2026-11');
    expect(res.monthlySeries[1].service).toBe(150);
    expect(res.monthlySeries[1].income).toBe(100);

    // Donut has 3 slices sorted descending: service (150), fuel (128), expense (22)
    expect(res.donutSlices.map((s) => s.id)).toEqual(['service', 'fuel', 'expense']);
    expect(res.donutTotal).toBe(300);

    // Odometer series chronologically ordered
    expect(res.odometerSeries).toHaveLength(6);
    expect(res.odometerSeries[0].odometerKm).toBe(10000);
    expect(res.odometerSeries[5].odometerKm).toBe(11200);
  });

  it('filters by custom date range accurately', () => {
    const range = resolveDateRange('custom', '2026-11-01', '2026-11-30');
    const res = computeReportData({
      tab: 'general',
      fuelLogs: sampleFuelLogs,
      entries: sampleEntries,
      catalogs: INITIAL_CATALOGS,
      from: range.from,
      to: range.to,
      vehicle: sampleVehicle,
    });

    expect(res.totalEntriesCount).toBe(4);
    expect(res.costKpi.total).toBe(224); // 74 + 150
    expect(res.incomeKpi.total).toBe(100);
  });

  it('computes trip-specific distance KPI and purpose donut', () => {
    const res = computeReportData({
      tab: 'trip',
      fuelLogs: sampleFuelLogs,
      entries: sampleEntries,
      catalogs: INITIAL_CATALOGS,
      from: null,
      to: null,
      vehicle: sampleVehicle,
    });

    expect(res.totalEntriesCount).toBe(1);
    expect(res.distanceKpi.total).toBe(200);
    expect(res.donutUnit).toBe('km');
    expect(res.donutSlices[0].label).toBe('Επαγγελματική');
    expect(res.donutSlices[0].value).toBe(200);
  });
});
