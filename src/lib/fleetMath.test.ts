import { describe, expect, it } from 'vitest';
import { computeFleetComparison } from './fleetMath';
import type { FuelLog, GenericEntry, Vehicle } from '../types/models';

const car: Vehicle = {
  id: 'veh_car',
  name: 'Toyota Corolla',
  brand: 'Toyota',
  model: 'Corolla Hybrid',
  fuelTypeIds: ['fuel_unleaded_95'],
  initialOdometerKm: 40000,
  currentOdometerKm: 41000,
  isDefault: false,
  isArchived: false,
  updatedAt: '2026-12-01T00:00:00.000Z',
  syncStatus: 'synced',
};

const scooter: Vehicle = {
  id: 'veh_pcx',
  name: 'Honda PCX 125',
  brand: 'Honda',
  model: 'PCX 125',
  fuelTypeIds: ['fuel_unleaded_95'],
  initialOdometerKm: 5000,
  currentOdometerKm: 6000,
  isDefault: true,
  isArchived: false,
  updatedAt: '2026-12-01T00:00:00.000Z',
  syncStatus: 'synced',
};

const archivedVeh: Vehicle = {
  ...car,
  id: 'veh_old',
  name: 'Old Car',
  isArchived: true,
};

const logs: FuelLog[] = [
  // Corolla: 1000 km, 55 L, 99 € -> 5.5 L/100km
  {
    id: 'f1',
    vehicleId: 'veh_car',
    dateTime: '2026-10-01T10:00:00.000Z',
    odometerKm: 40000,
    fuelTypeId: 'fuel_unleaded_95',
    pricePerLiter: 1.8,
    liters: 30,
    totalCost: 54,
    isFullTank: true,
    updatedAt: '2026-10-01T10:00:00.000Z',
    syncStatus: 'synced',
  },
  {
    id: 'f2',
    vehicleId: 'veh_car',
    dateTime: '2026-11-01T10:00:00.000Z',
    odometerKm: 41000,
    fuelTypeId: 'fuel_unleaded_95',
    pricePerLiter: 1.8,
    liters: 55,
    totalCost: 99,
    isFullTank: true,
    updatedAt: '2026-11-01T10:00:00.000Z',
    syncStatus: 'synced',
  },
  // PCX 125: 1000 km, 25 L, 45 € -> 2.5 L/100km
  {
    id: 'f3',
    vehicleId: 'veh_pcx',
    dateTime: '2026-10-01T10:00:00.000Z',
    odometerKm: 5000,
    fuelTypeId: 'fuel_unleaded_95',
    pricePerLiter: 1.8,
    liters: 6,
    totalCost: 10.8,
    isFullTank: true,
    updatedAt: '2026-10-01T10:00:00.000Z',
    syncStatus: 'synced',
  },
  {
    id: 'f4',
    vehicleId: 'veh_pcx',
    dateTime: '2026-11-01T10:00:00.000Z',
    odometerKm: 6000,
    fuelTypeId: 'fuel_unleaded_95',
    pricePerLiter: 1.8,
    liters: 25,
    totalCost: 45,
    isFullTank: true,
    updatedAt: '2026-11-01T10:00:00.000Z',
    syncStatus: 'synced',
  },
];

const entries: GenericEntry[] = [
  {
    id: 'e1',
    type: 'service',
    vehicleId: 'veh_car',
    dateTime: '2026-11-10T10:00:00.000Z',
    amount: 147,
    updatedAt: '2026-11-10T10:00:00.000Z',
    syncStatus: 'synced',
  },
  {
    id: 'e2',
    type: 'expense',
    vehicleId: 'veh_pcx',
    dateTime: '2026-11-12T10:00:00.000Z',
    amount: 14.2,
    updatedAt: '2026-11-12T10:00:00.000Z',
    syncStatus: 'synced',
  },
];

describe('computeFleetComparison', () => {
  it('compares active vehicles, excludes archived, and identifies efficiency leaders', () => {
    const res = computeFleetComparison({
      vehicles: [car, scooter, archivedVeh],
      fuelLogs: logs,
      entries,
      preset: 'all',
    });

    expect(res.items).toHaveLength(2);

    const carStats = res.items.find((i) => i.vehicle.id === 'veh_car');
    const pcxStats = res.items.find((i) => i.vehicle.id === 'veh_pcx');

    expect(carStats?.fuelCost).toBe(153);
    expect(carStats?.otherCost).toBe(147);
    expect(carStats?.totalCost).toBe(300);
    expect(carStats?.distanceKm).toBe(1000);
    expect(carStats?.avgConsumptionL100).toBe(5.5);
    expect(carStats?.costPerKm).toBe(0.3);

    expect(pcxStats?.fuelCost).toBe(55.8);
    expect(pcxStats?.otherCost).toBe(14.2);
    expect(pcxStats?.totalCost).toBe(70);
    expect(pcxStats?.distanceKm).toBe(1000);
    expect(pcxStats?.avgConsumptionL100).toBe(2.5);
    expect(pcxStats?.costPerKm).toBe(0.07);

    expect(res.bestCostPerKmVehicleId).toBe('veh_pcx');
    expect(res.bestConsumptionVehicleId).toBe('veh_pcx');
    expect(res.fleetTotalCost).toBe(370);
    expect(res.fleetTotalDistanceKm).toBe(2000);
  });
});
