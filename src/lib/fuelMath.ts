import { differenceInCalendarDays, parseISO } from 'date-fns';
import type {
  EnrichedFuelLog,
  FuelLog,
  MonthlyFuelSummary,
  NextRefuelEstimate,
  Vehicle,
} from '../types/models';
import { formatMonthTitle } from './format';

export type FuelCalcField = 'pricePerLiter' | 'totalCost' | 'liters';

export interface FuelTriadState {
  pricePerLiter: string;
  totalCost: string;
  liters: string;
}

function roundTo(n: number, decimals: number): number {
  const p = 10 ** decimals;
  return Math.round((n + Number.EPSILON) * p) / p;
}

function parsePositive(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

/**
 * Given the user editing `editedField` to `newValue`, updates the 3-field triad
 * (pricePerLiter, totalCost, liters) by auto-computing the 3rd field using the
 * two most recently edited fields.
 */
export function calculateFuelTriad(
  current: FuelTriadState,
  recentOrder: FuelCalcField[],
  editedField: FuelCalcField,
  newValue: string
): {
  values: FuelTriadState;
  recentOrder: FuelCalcField[];
  autoCalculatedField: FuelCalcField | null;
} {
  const nextValues: FuelTriadState = { ...current, [editedField]: newValue };
  const nextOrder = [editedField, ...recentOrder.filter((f) => f !== editedField)].slice(0, 2);

  // When clearing the edited field, keep other values untouched
  if (!newValue.trim()) {
    return {
      values: nextValues,
      recentOrder: nextOrder.filter((f) => f !== editedField),
      autoCalculatedField: null,
    };
  }

  // Need two valid recent fields to compute the third
  if (nextOrder.length < 2) {
    return { values: nextValues, recentOrder: nextOrder, autoCalculatedField: null };
  }

  const allFields: FuelCalcField[] = ['pricePerLiter', 'totalCost', 'liters'];
  const target = allFields.find((f) => !nextOrder.includes(f));
  if (!target) {
    return { values: nextValues, recentOrder: nextOrder, autoCalculatedField: null };
  }

  const p = parsePositive(nextValues.pricePerLiter);
  const c = parsePositive(nextValues.totalCost);
  const l = parsePositive(nextValues.liters);

  if (target === 'liters' && c !== null && p !== null) {
    nextValues.liters = String(roundTo(c / p, 2));
    return { values: nextValues, recentOrder: nextOrder, autoCalculatedField: 'liters' };
  }
  if (target === 'totalCost' && l !== null && p !== null) {
    nextValues.totalCost = String(roundTo(l * p, 2));
    return { values: nextValues, recentOrder: nextOrder, autoCalculatedField: 'totalCost' };
  }
  if (target === 'pricePerLiter' && c !== null && l !== null) {
    nextValues.pricePerLiter = String(roundTo(c / l, 3));
    return { values: nextValues, recentOrder: nextOrder, autoCalculatedField: 'pricePerLiter' };
  }

  return { values: nextValues, recentOrder: nextOrder, autoCalculatedField: null };
}

/**
 * Sorts logs chronologically (oldest -> newest) and calculates distance since
 * previous fill-up and accurate full-to-full fuel consumption (L/100km).
 * Returns logs sorted newest -> oldest for timeline display.
 */
export function enrichFuelLogs(logs: FuelLog[]): EnrichedFuelLog[] {
  const active = logs.filter((l) => !l.deletedAt);
  const asc = [...active].sort((a, b) => {
    if (a.odometerKm !== b.odometerKm) return a.odometerKm - b.odometerKm;
    return a.dateTime.localeCompare(b.dateTime);
  });

  let lastFullIndex = -1;
  let partialLitersSinceFull = 0;

  const enrichedAsc: EnrichedFuelLog[] = asc.map((log, idx) => {
    const prev = idx > 0 ? asc[idx - 1] : null;
    const distanceSincePrev =
      prev && log.odometerKm > prev.odometerKm ? log.odometerKm - prev.odometerKm : null;

    let consumptionL100: number | null = null;
    let costPerKm: number | null = null;

    if (log.isFullTank) {
      if (lastFullIndex >= 0) {
        const lastFull = asc[lastFullIndex];
        const cycleDistance = log.odometerKm - lastFull.odometerKm;
        const cycleLiters = partialLitersSinceFull + log.liters;
        if (cycleDistance > 0 && cycleLiters > 0) {
          consumptionL100 = roundTo((cycleLiters / cycleDistance) * 100, 2);
        }
      }
      lastFullIndex = idx;
      partialLitersSinceFull = 0;
    } else if (lastFullIndex >= 0) {
      partialLitersSinceFull += log.liters;
    }

    if (distanceSincePrev && distanceSincePrev > 0 && log.totalCost > 0) {
      costPerKm = roundTo(log.totalCost / distanceSincePrev, 3);
    }

    return {
      ...log,
      computedDistanceKm: distanceSincePrev,
      computedConsumptionL100: consumptionL100,
      costPerKm,
    };
  });

  return enrichedAsc.sort((a, b) => {
    const dt = b.dateTime.localeCompare(a.dateTime);
    if (dt !== 0) return dt;
    return b.odometerKm - a.odometerKm;
  });
}

function monthKeyFromIso(iso: string): string {
  return iso.slice(0, 7);
}

/**
 * Groups enriched fuel logs into monthly summaries with Pro metrics:
 * total €, total km, avg L/100km, distance/day, and comparison vs previous month.
 */
export function buildMonthlyFuelSummaries(enrichedLogs: EnrichedFuelLog[]): MonthlyFuelSummary[] {
  const byMonth = new Map<string, EnrichedFuelLog[]>();
  for (const log of enrichedLogs) {
    const key = monthKeyFromIso(log.dateTime);
    const list = byMonth.get(key) ?? [];
    list.push(log);
    byMonth.set(key, list);
  }

  // Build chronologically oldest -> newest so month-over-month comparison is straightforward
  const sortedKeysAsc = Array.from(byMonth.keys()).sort((a, b) => a.localeCompare(b));
  const summariesAsc: MonthlyFuelSummary[] = [];

  for (let i = 0; i < sortedKeysAsc.length; i++) {
    const key = sortedKeysAsc[i];
    const entries = (byMonth.get(key) ?? []).sort((a, b) => b.dateTime.localeCompare(a.dateTime));

    const totalCost = roundTo(
      entries.reduce((sum, e) => sum + e.totalCost, 0),
      2
    );
    const totalLiters = roundTo(
      entries.reduce((sum, e) => sum + e.liters, 0),
      2
    );
    const totalDistanceKm = entries.reduce((sum, e) => sum + (e.computedDistanceKm ?? 0), 0);
    const avgPricePerLiter = totalLiters > 0 ? roundTo(totalCost / totalLiters, 3) : null;

    // Average full-to-full consumption for entries in this month
    const validConsumptions = entries
      .map((e) => e.computedConsumptionL100)
      .filter((v): v is number => v !== null && v > 0);
    const avgConsumptionL100 =
      validConsumptions.length > 0
        ? roundTo(
            validConsumptions.reduce((s, v) => s + v, 0) / validConsumptions.length,
            2
          )
        : null;

    // Days covered: use calendar days in that month (or elapsed days if current month)
    const [year, month] = key.split('-').map(Number);
    const daysInMonth = new Date(year, month, 0).getDate();
    const now = new Date();
    const isCurrentMonth = now.getFullYear() === year && now.getMonth() + 1 === month;
    const daysCovered = isCurrentMonth ? Math.max(1, now.getDate()) : daysInMonth;
    const distancePerDay = totalDistanceKm > 0 ? roundTo(totalDistanceKm / daysCovered, 1) : null;

    // Compare with previous month summary that has consumption data
    let prevSummary: MonthlyFuelSummary | null = null;
    for (let j = summariesAsc.length - 1; j >= 0; j--) {
      if (summariesAsc[j].avgConsumptionL100 !== null) {
        prevSummary = summariesAsc[j];
        break;
      }
    }

    let efficiencyDeltaL100: number | null = null;
    let efficiencyDeltaPct: number | null = null;
    let previousMonthLabel: string | null = null;

    if (
      avgConsumptionL100 !== null &&
      prevSummary?.avgConsumptionL100 !== null &&
      prevSummary !== null &&
      prevSummary.avgConsumptionL100 > 0
    ) {
      efficiencyDeltaL100 = roundTo(avgConsumptionL100 - prevSummary.avgConsumptionL100, 2);
      efficiencyDeltaPct = roundTo(
        ((avgConsumptionL100 - prevSummary.avgConsumptionL100) / prevSummary.avgConsumptionL100) *
          100,
        1
      );
      previousMonthLabel = prevSummary.label;
    }

    summariesAsc.push({
      monthKey: key,
      label: formatMonthTitle(key),
      totalCost,
      totalLiters,
      totalDistanceKm,
      refuelCount: entries.length,
      avgPricePerLiter,
      avgConsumptionL100,
      distancePerDay,
      daysCovered,
      efficiencyDeltaL100,
      efficiencyDeltaPct,
      previousMonthLabel,
      entries,
    });
  }

  return summariesAsc.reverse();
}

/**
 * Estimates next refuel date/km using average consumption, tank capacity (or
 * average distance between fill-ups), and recent daily driving pace.
 */
export function estimateNextRefuel(
  enrichedLogs: EnrichedFuelLog[],
  vehicle: Vehicle | null
): NextRefuelEstimate | null {
  if (enrichedLogs.length < 2) return null;

  const validConsumptions = enrichedLogs
    .map((e) => e.computedConsumptionL100)
    .filter((v): v is number => v !== null && v > 0);
  const avgConsumptionL100 =
    validConsumptions.length > 0
      ? roundTo(validConsumptions.reduce((s, v) => s + v, 0) / validConsumptions.length, 2)
      : null;

  const oldest = enrichedLogs[enrichedLogs.length - 1];
  const latest = enrichedLogs[0];
  const totalKm = latest.odometerKm - oldest.odometerKm;
  const spanDays = Math.max(1, differenceInCalendarDays(parseISO(latest.dateTime), parseISO(oldest.dateTime)));
  const avgKmPerDay = totalKm > 0 ? roundTo(totalKm / spanDays, 1) : null;

  // Estimate range per tank
  let avgTankRangeKm: number | null = null;
  if (vehicle?.tankCapacityL && avgConsumptionL100 && avgConsumptionL100 > 0) {
    // Practical refuel around 85% tank usage (reserve safety margin)
    avgTankRangeKm = Math.round(((vehicle.tankCapacityL * 0.85) / avgConsumptionL100) * 100);
  } else {
    const dists = enrichedLogs
      .map((e) => e.computedDistanceKm)
      .filter((v): v is number => v !== null && v > 50);
    if (dists.length > 0) {
      avgTankRangeKm = Math.round(dists.reduce((s, v) => s + v, 0) / dists.length);
    }
  }

  if (!avgTankRangeKm) {
    return {
      estimatedDays: null,
      estimatedKmRemaining: null,
      estimatedNextOdometerKm: null,
      avgConsumptionL100,
      avgKmPerDay,
      avgTankRangeKm: null,
      progressPct: 0,
    };
  }

  const estimatedNextOdometerKm = latest.odometerKm + avgTankRangeKm;
  const currentOdo = vehicle ? Math.max(vehicle.currentOdometerKm, latest.odometerKm) : latest.odometerKm;
  const elapsedSinceLatest = Math.max(0, currentOdo - latest.odometerKm);
  const estimatedKmRemaining = Math.max(0, avgTankRangeKm - elapsedSinceLatest);
  const estimatedDays =
    avgKmPerDay && avgKmPerDay > 0 ? Math.max(0, Math.round(estimatedKmRemaining / avgKmPerDay)) : null;
  const progressPct = Math.min(100, Math.max(0, Math.round((elapsedSinceLatest / avgTankRangeKm) * 100)));

  return {
    estimatedDays,
    estimatedKmRemaining,
    estimatedNextOdometerKm,
    avgConsumptionL100,
    avgKmPerDay,
    avgTankRangeKm,
    progressPct,
  };
}
