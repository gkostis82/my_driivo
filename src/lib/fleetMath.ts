import type { FuelLog, GenericEntry, Vehicle } from '../types/models';
import { enrichFuelLogs } from './fuelMath';
import { resolveDateRange, type DateRangePreset } from './reportsMath';

export interface VehicleFleetStats {
  vehicle: Vehicle;
  totalCost: number;
  fuelCost: number;
  otherCost: number; // expenses + services
  totalIncome: number;
  totalLiters: number;
  distanceKm: number;
  avgConsumptionL100: number | null;
  costPerKm: number | null;
  entriesCount: number;
}

export interface FleetComparisonResult {
  items: VehicleFleetStats[];
  fleetTotalCost: number;
  fleetTotalDistanceKm: number;
  bestCostPerKmVehicleId: string | null;
  bestConsumptionVehicleId: string | null;
  highestDistanceVehicleId: string | null;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function round3(n: number): number {
  return Math.round((n + Number.EPSILON) * 1000) / 1000;
}

function inRange(iso: string, from: Date | null, to: Date | null): boolean {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
}

export function computeFleetComparison(params: {
  vehicles: Vehicle[];
  fuelLogs: FuelLog[];
  entries: GenericEntry[];
  preset?: DateRangePreset;
  now?: Date;
}): FleetComparisonResult {
  const { vehicles, fuelLogs, entries, preset = 'all', now = new Date() } = params;
  const activeVehicles = vehicles.filter((v) => !v.deletedAt && !v.isArchived);
  const { from, to } = resolveDateRange(preset, undefined, undefined, now);

  const items: VehicleFleetStats[] = activeVehicles.map((vehicle) => {
    const vehFuelAll = fuelLogs.filter((l) => !l.deletedAt && l.vehicleId === vehicle.id);
    const enrichedFuel = enrichFuelLogs(vehFuelAll);
    const filteredFuel = enrichedFuel.filter((l) => inRange(l.dateTime, from, to));

    const filteredEntries = entries.filter(
      (e) => !e.deletedAt && e.vehicleId === vehicle.id && inRange(e.dateTime, from, to)
    );

    const fuelCost = round2(filteredFuel.reduce((s, l) => s + l.totalCost, 0));
    const totalLiters = round2(filteredFuel.reduce((s, l) => s + l.liters, 0));

    let otherCost = 0;
    let totalIncome = 0;
    let tripDistance = 0;

    for (const e of filteredEntries) {
      if ((e.type === 'expense' || e.type === 'service') && e.amount) {
        otherCost += e.amount;
      } else if (e.type === 'income' && e.amount) {
        totalIncome += e.amount;
      } else if (e.type === 'trip') {
        const md = e.metadata ?? {};
        if (typeof md.distanceKm === 'number' && md.distanceKm > 0) {
          tripDistance += md.distanceKm;
        }
      }
    }

    otherCost = round2(otherCost);
    totalIncome = round2(totalIncome);
    const totalCost = round2(fuelCost + otherCost);

    // Distance calculation across odometer readings in period
    const odoReadings: number[] = [];
    for (const f of filteredFuel) {
      if (f.odometerKm > 0) odoReadings.push(f.odometerKm);
    }
    for (const e of filteredEntries) {
      if (typeof e.odometerKm === 'number' && e.odometerKm > 0) odoReadings.push(e.odometerKm);
    }

    let distanceKm = 0;
    if (odoReadings.length >= 2) {
      distanceKm = Math.max(0, Math.max(...odoReadings) - Math.min(...odoReadings));
    } else if (preset === 'all') {
      const maxOdo = Math.max(vehicle.currentOdometerKm, ...odoReadings, 0);
      distanceKm = Math.max(0, maxOdo - vehicle.initialOdometerKm);
    } else {
      const fuelDist = filteredFuel.reduce((s, l) => s + (l.computedDistanceKm ?? 0), 0);
      distanceKm = Math.round(Math.max(fuelDist, tripDistance));
    }

    const validCons = filteredFuel
      .map((l) => l.computedConsumptionL100)
      .filter((v): v is number => v !== null && v > 0);
    const avgConsumptionL100 =
      validCons.length > 0
        ? round2(validCons.reduce((s, v) => s + v, 0) / validCons.length)
        : null;

    const costPerKm = distanceKm > 0 && totalCost > 0 ? round3(totalCost / distanceKm) : null;

    return {
      vehicle,
      totalCost,
      fuelCost,
      otherCost,
      totalIncome,
      totalLiters,
      distanceKm,
      avgConsumptionL100,
      costPerKm,
      entriesCount: filteredFuel.length + filteredEntries.length,
    };
  });

  // Sort by totalCost desc (keep active vehicles visible even with 0 cost)
  items.sort((a, b) => b.totalCost - a.totalCost || b.distanceKm - a.distanceKm);

  const fleetTotalCost = round2(items.reduce((s, x) => s + x.totalCost, 0));
  const fleetTotalDistanceKm = items.reduce((s, x) => s + x.distanceKm, 0);

  const withCostPerKm = items.filter((i) => i.costPerKm !== null && i.costPerKm > 0);
  const bestCostPerKmVehicleId =
    withCostPerKm.length > 0
      ? withCostPerKm.reduce((best, cur) =>
          (cur.costPerKm ?? Infinity) < (best.costPerKm ?? Infinity) ? cur : best
        ).vehicle.id
      : null;

  const withConsumption = items.filter((i) => i.avgConsumptionL100 !== null && i.avgConsumptionL100 > 0);
  const bestConsumptionVehicleId =
    withConsumption.length > 0
      ? withConsumption.reduce((best, cur) =>
          (cur.avgConsumptionL100 ?? Infinity) < (best.avgConsumptionL100 ?? Infinity) ? cur : best
        ).vehicle.id
      : null;

  const withDistance = items.filter((i) => i.distanceKm > 0);
  const highestDistanceVehicleId =
    withDistance.length > 0
      ? withDistance.reduce((best, cur) => (cur.distanceKm > best.distanceKm ? cur : best)).vehicle.id
      : null;

  return {
    items,
    fleetTotalCost,
    fleetTotalDistanceKm,
    bestCostPerKmVehicleId,
    bestConsumptionVehicleId,
    highestDistanceVehicleId,
  };
}
