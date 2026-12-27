import { describe, expect, it } from 'vitest';
import {
  buildMonthlyFuelSummaries,
  calculateFuelTriad,
  enrichFuelLogs,
  estimateNextRefuel,
} from './fuelMath';
import type { FuelLog, Vehicle } from '../types/models';

function makeLog(overrides: Partial<FuelLog>): FuelLog {
  return {
    id: overrides.id ?? 'log',
    vehicleId: 'v1',
    dateTime: overrides.dateTime ?? '2026-10-10T10:00:00.000Z',
    odometerKm: overrides.odometerKm ?? 10000,
    fuelTypeId: 'fuel_unleaded_95',
    pricePerLiter: overrides.pricePerLiter ?? 1.8,
    liters: overrides.liters ?? 30,
    totalCost: overrides.totalCost ?? 54,
    isFullTank: overrides.isFullTank ?? true,
    updatedAt: '2026-10-10T10:00:00.000Z',
    syncStatus: 'synced',
  };
}

describe('calculateFuelTriad', () => {
  it('computes liters when price/L and total cost are entered', () => {
    const step1 = calculateFuelTriad(
      { pricePerLiter: '', totalCost: '', liters: '' },
      [],
      'pricePerLiter',
      '1.800'
    );
    const step2 = calculateFuelTriad(step1.values, step1.recentOrder, 'totalCost', '54');

    expect(step2.autoCalculatedField).toBe('liters');
    expect(step2.values.liters).toBe('30');
  });

  it('computes total cost when liters and price/L are entered', () => {
    const step1 = calculateFuelTriad(
      { pricePerLiter: '', totalCost: '', liters: '' },
      [],
      'liters',
      '40'
    );
    const step2 = calculateFuelTriad(step1.values, step1.recentOrder, 'pricePerLiter', '1.75');

    expect(step2.autoCalculatedField).toBe('totalCost');
    expect(step2.values.totalCost).toBe('70');
  });

  it('computes price/L when total cost and liters are entered (with Greek comma)', () => {
    const step1 = calculateFuelTriad(
      { pricePerLiter: '', totalCost: '', liters: '' },
      [],
      'totalCost',
      '63,00'
    );
    const step2 = calculateFuelTriad(step1.values, step1.recentOrder, 'liters', '35');

    expect(step2.autoCalculatedField).toBe('pricePerLiter');
    expect(step2.values.pricePerLiter).toBe('1.8');
  });
});

describe('enrichFuelLogs (full-to-full consumption)', () => {
  it('accumulates partial fill-ups into the next full tank cycle', () => {
    const logs = [
      makeLog({ id: '1', dateTime: '2026-10-01T10:00:00Z', odometerKm: 10000, liters: 35, totalCost: 63, isFullTank: true }),
      makeLog({ id: '2', dateTime: '2026-10-10T10:00:00Z', odometerKm: 10300, liters: 20, totalCost: 36, isFullTank: false }),
      makeLog({ id: '3', dateTime: '2026-10-20T10:00:00Z', odometerKm: 10600, liters: 16, totalCost: 28.8, isFullTank: true }),
    ];

    const enriched = enrichFuelLogs(logs);
    const byId = new Map(enriched.map((l) => [l.id, l]));

    // Baseline full tank has no prior cycle
    expect(byId.get('1')?.computedConsumptionL100).toBeNull();
    // Partial fill-up does not compute consumption
    expect(byId.get('2')?.computedDistanceKm).toBe(300);
    expect(byId.get('2')?.computedConsumptionL100).toBeNull();
    // Full tank closes cycle: (20 + 16) / 600 * 100 = 6.00 L/100km
    expect(byId.get('3')?.computedDistanceKm).toBe(300);
    expect(byId.get('3')?.computedConsumptionL100).toBe(6);
  });
});

describe('buildMonthlyFuelSummaries', () => {
  it('calculates monthly totals and efficiency delta vs previous month', () => {
    const logs = [
      makeLog({ id: '1', dateTime: '2026-10-01T10:00:00Z', odometerKm: 10000, liters: 30, totalCost: 54, isFullTank: true }),
      makeLog({ id: '2', dateTime: '2026-10-20T10:00:00Z', odometerKm: 10500, liters: 30, totalCost: 54, isFullTank: true }), // 6.0 L/100km
      makeLog({ id: '3', dateTime: '2026-11-15T10:00:00Z', odometerKm: 11000, liters: 27, totalCost: 48.6, isFullTank: true }), // 5.4 L/100km (-10%)
    ];

    const summaries = buildMonthlyFuelSummaries(enrichFuelLogs(logs));
    expect(summaries[0].monthKey).toBe('2026-11');
    expect(summaries[0].avgConsumptionL100).toBe(5.4);
    expect(summaries[0].efficiencyDeltaL100).toBe(-0.6);
    expect(summaries[0].efficiencyDeltaPct).toBe(-10);
    expect(summaries[1].monthKey).toBe('2026-10');
    expect(summaries[1].totalCost).toBe(108);
    expect(summaries[1].totalDistanceKm).toBe(500);
  });
});

describe('estimateNextRefuel', () => {
  it('returns positive range and progress estimates', () => {
    const vehicle: Vehicle = {
      id: 'v1',
      name: 'Demo',
      brand: 'Toyota',
      model: 'Corolla',
      fuelTypeIds: ['fuel_unleaded_95'],
      tankCapacityL: 45,
      initialOdometerKm: 10000,
      currentOdometerKm: 10600,
      isDefault: true,
      isArchived: false,
      updatedAt: '2026-10-20T10:00:00Z',
      syncStatus: 'synced',
    };
    const logs = [
      makeLog({ id: '1', dateTime: '2026-10-01T10:00:00Z', odometerKm: 10000, liters: 30, totalCost: 54, isFullTank: true }),
      makeLog({ id: '2', dateTime: '2026-10-16T10:00:00Z', odometerKm: 10600, liters: 36, totalCost: 64.8, isFullTank: true }), // 6.0 L/100km, 40 km/day
    ];

    const estimate = estimateNextRefuel(enrichFuelLogs(logs), vehicle);
    expect(estimate).not.toBeNull();
    expect(estimate?.avgConsumptionL100).toBe(6);
    expect(estimate?.avgKmPerDay).toBe(40);
    expect(estimate?.avgTankRangeKm).toBeGreaterThan(500);
    expect(estimate?.estimatedDays).toBeGreaterThan(0);
  });
});
