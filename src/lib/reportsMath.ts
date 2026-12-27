import {
  differenceInCalendarDays,
  endOfDay,
  endOfYear,
  format,
  parseISO,
  startOfDay,
  startOfYear,
  subDays,
  subMonths,
  subYears,
} from 'date-fns';
import { el } from 'date-fns/locale';
import type { CatalogItem, FuelLog, GenericEntry, Vehicle } from '../types/models';
import { ENTRY_VISUAL_META, getTripPurposeLabel, isActiveEntryFormType } from './entryMeta';
import { enrichFuelLogs } from './fuelMath';
import { formatDateShort, formatMonthTitle } from './format';

export type ReportTab = 'general' | 'refuel' | 'expense' | 'income' | 'service' | 'trip';

export type DateRangePreset =
  | 'all'
  | '30d'
  | '3m'
  | '6m'
  | 'this_year'
  | 'last_year'
  | 'custom';

export interface ResolvedDateRange {
  from: Date | null;
  to: Date | null;
  label: string;
}

export interface KpiMetric {
  total: number;
  perDay: number | null;
  perKm: number | null;
}

export interface DistanceKpiMetric {
  total: number;
  perDay: number | null;
  perEntry: number | null;
}

export interface MonthlyReportPoint {
  monthKey: string;
  shortLabel: string;
  fullLabel: string;
  fuel: number;
  expense: number;
  service: number;
  income: number;
  totalCost: number;
  net: number;
  distanceKm: number;
  count: number;
}

export interface DonutSlice {
  id: string;
  label: string;
  value: number;
  pct: number;
  color: string;
  count: number;
}

export interface OdometerPoint {
  id: string;
  dateTime: string;
  dateLabel: string;
  odometerKm: number;
  deltaKm: number | null;
  sourceLabel: string;
  color: string;
}

export interface ReportComputation {
  tab: ReportTab;
  totalEntriesCount: number;
  spanDays: number;
  balanceKpi: KpiMetric;
  distanceKpi: DistanceKpiMetric;
  costKpi: KpiMetric;
  incomeKpi: KpiMetric;
  fuelHighlights: {
    totalLiters: number;
    avgConsumptionL100: number | null;
    avgPricePerLiter: number | null;
    refuelCount: number;
  };
  monthlySeries: MonthlyReportPoint[];
  donutTitle: string;
  donutUnit: 'eur' | 'km';
  donutTotal: number;
  donutSlices: DonutSlice[];
  odometerSeries: OdometerPoint[];
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function round3(n: number): number {
  return Math.round((n + Number.EPSILON) * 1000) / 1000;
}

const FALLBACK_PALETTE = [
  '#006978',
  '#F57C00',
  '#E53935',
  '#6D4C41',
  '#2E7D32',
  '#1E88E5',
  '#8E24AA',
  '#00897B',
  '#546E7A',
  '#D81B60',
];

export function resolveDateRange(
  preset: DateRangePreset,
  customFrom?: string,
  customTo?: string,
  now: Date = new Date()
): ResolvedDateRange {
  const todayEnd = endOfDay(now);

  switch (preset) {
    case '30d':
      return {
        from: startOfDay(subDays(now, 29)),
        to: todayEnd,
        label: 'Τελευταίες 30 ημέρες',
      };
    case '3m':
      return {
        from: startOfDay(subMonths(now, 3)),
        to: todayEnd,
        label: 'Τελευταίοι 3 μήνες',
      };
    case '6m':
      return {
        from: startOfDay(subMonths(now, 6)),
        to: todayEnd,
        label: 'Τελευταίοι 6 μήνες',
      };
    case 'this_year':
      return {
        from: startOfYear(now),
        to: todayEnd,
        label: `Έτος ${now.getFullYear()}`,
      };
    case 'last_year': {
      const prev = subYears(now, 1);
      return {
        from: startOfYear(prev),
        to: endOfYear(prev),
        label: `Έτος ${prev.getFullYear()}`,
      };
    }
    case 'custom': {
      const f = customFrom ? startOfDay(parseISO(customFrom)) : null;
      const t = customTo ? endOfDay(parseISO(customTo)) : null;
      const validF = f && !Number.isNaN(f.getTime()) ? f : null;
      const validT = t && !Number.isNaN(t.getTime()) ? t : null;
      const label =
        validF && validT
          ? `${formatDateShort(validF.toISOString())} – ${formatDateShort(validT.toISOString())}`
          : validF
            ? `Από ${formatDateShort(validF.toISOString())}`
            : validT
              ? `Έως ${formatDateShort(validT.toISOString())}`
              : 'Προσαρμοσμένο εύρος';
      return { from: validF, to: validT, label };
    }
    case 'all':
    default:
      return { from: null, to: null, label: 'Όλος ο χρόνος' };
  }
}

function inDateRange(iso: string, from: Date | null, to: Date | null): boolean {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
}

function getTripDistance(entry: GenericEntry): number {
  const md = entry.metadata ?? {};
  if (typeof md.distanceKm === 'number' && md.distanceKm > 0) return md.distanceKm;
  if (
    typeof md.startOdometerKm === 'number' &&
    typeof md.endOdometerKm === 'number' &&
    md.endOdometerKm > md.startOdometerKm
  ) {
    return md.endOdometerKm - md.startOdometerKm;
  }
  return 0;
}

function shortMonthLabel(monthKey: string): string {
  try {
    const [y, m] = monthKey.split('-').map(Number);
    const d = new Date(y, (m || 1) - 1, 1);
    const raw = format(d, 'MMM', { locale: el }).replace('.', '');
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  } catch {
    return monthKey;
  }
}

export function computeReportData(params: {
  tab: ReportTab;
  fuelLogs: FuelLog[];
  entries: GenericEntry[];
  catalogs: CatalogItem[];
  from: Date | null;
  to: Date | null;
  vehicle: Vehicle | null;
}): ReportComputation {
  const { tab, fuelLogs, entries, catalogs, from, to, vehicle } = params;
  const catalogById = new Map(catalogs.map((c) => [c.id, c]));

  // Enrich all vehicle fuel logs first so full-to-full consumption stays accurate across boundaries
  const allEnrichedFuel = enrichFuelLogs(fuelLogs);
  const filteredFuel = allEnrichedFuel.filter((l) => inDateRange(l.dateTime, from, to));
  const filteredEntries = entries.filter(
    (e) => !e.deletedAt && isActiveEntryFormType(e.type) && inDateRange(e.dateTime, from, to)
  );

  const expenses = filteredEntries.filter((e) => e.type === 'expense');
  const services = filteredEntries.filter((e) => e.type === 'service');
  const incomes = filteredEntries.filter((e) => e.type === 'income');
  const trips = filteredEntries.filter((e) => e.type === 'trip');
  const odometers = filteredEntries.filter((e) => e.type === 'odometer');

  // Determine entries belonging to current tab
  const tabDates: string[] = [];
  let totalEntriesCount = 0;

  if (tab === 'general') {
    totalEntriesCount = filteredFuel.length + filteredEntries.length;
    filteredFuel.forEach((f) => tabDates.push(f.dateTime));
    filteredEntries.forEach((e) => tabDates.push(e.dateTime));
  } else if (tab === 'refuel') {
    totalEntriesCount = filteredFuel.length;
    filteredFuel.forEach((f) => tabDates.push(f.dateTime));
  } else if (tab === 'expense') {
    totalEntriesCount = expenses.length;
    expenses.forEach((e) => tabDates.push(e.dateTime));
  } else if (tab === 'service') {
    totalEntriesCount = services.length;
    services.forEach((e) => tabDates.push(e.dateTime));
  } else if (tab === 'income') {
    totalEntriesCount = incomes.length;
    incomes.forEach((e) => tabDates.push(e.dateTime));
  } else if (tab === 'trip') {
    totalEntriesCount = trips.length;
    trips.forEach((e) => tabDates.push(e.dateTime));
  }

  // Span days calculation
  let spanDays = 1;
  if (from && to) {
    spanDays = Math.max(1, differenceInCalendarDays(to, from) + 1);
  } else if (tabDates.length >= 2) {
    const sorted = [...tabDates].sort();
    spanDays = Math.max(
      1,
      differenceInCalendarDays(parseISO(sorted[sorted.length - 1]), parseISO(sorted[0])) + 1
    );
  }

  // Totals by category
  const fuelCost = round2(filteredFuel.reduce((s, l) => s + l.totalCost, 0));
  const expenseCost = round2(expenses.reduce((s, e) => s + (e.amount ?? 0), 0));
  const serviceCost = round2(services.reduce((s, e) => s + (e.amount ?? 0), 0));
  const totalIncomeAll = round2(incomes.reduce((s, e) => s + (e.amount ?? 0), 0));

  let activeCost = 0;
  let activeIncome = 0;

  if (tab === 'general') {
    activeCost = round2(fuelCost + expenseCost + serviceCost);
    activeIncome = totalIncomeAll;
  } else if (tab === 'refuel') {
    activeCost = fuelCost;
  } else if (tab === 'expense') {
    activeCost = expenseCost;
  } else if (tab === 'service') {
    activeCost = serviceCost;
  } else if (tab === 'income') {
    activeIncome = totalIncomeAll;
  }

  // Odometer points across filtered data (for odometer chart and distance KPI)
  const rawOdoPoints: Array<{
    id: string;
    dateTime: string;
    odometerKm: number;
    sourceLabel: string;
    color: string;
  }> = [];

  for (const f of filteredFuel) {
    if (f.odometerKm > 0) {
      rawOdoPoints.push({
        id: f.id,
        dateTime: f.dateTime,
        odometerKm: f.odometerKm,
        sourceLabel: ENTRY_VISUAL_META.refuel.label,
        color: ENTRY_VISUAL_META.refuel.color,
      });
    }
  }
  for (const e of filteredEntries) {
    if (typeof e.odometerKm === 'number' && e.odometerKm > 0 && isActiveEntryFormType(e.type)) {
      rawOdoPoints.push({
        id: e.id,
        dateTime: e.dateTime,
        odometerKm: e.odometerKm,
        sourceLabel: ENTRY_VISUAL_META[e.type].label,
        color: ENTRY_VISUAL_META[e.type].color,
      });
    }
  }

  rawOdoPoints.sort((a, b) => {
    const dt = a.dateTime.localeCompare(b.dateTime);
    if (dt !== 0) return dt;
    return a.odometerKm - b.odometerKm;
  });

  const odometerSeries: OdometerPoint[] = rawOdoPoints.map((pt, idx) => {
    const prev = idx > 0 ? rawOdoPoints[idx - 1] : null;
    const deltaKm = prev && pt.odometerKm >= prev.odometerKm ? pt.odometerKm - prev.odometerKm : null;
    return {
      ...pt,
      dateLabel: formatDateShort(pt.dateTime),
      deltaKm,
    };
  });

  // Total distance KPI
  let totalDistanceKm = 0;
  if (tab === 'trip') {
    totalDistanceKm = Math.round(trips.reduce((s, t) => s + getTripDistance(t), 0));
  } else if (odometerSeries.length >= 2) {
    const minOdo = odometerSeries.reduce((m, p) => Math.min(m, p.odometerKm), Infinity);
    const maxOdo = odometerSeries.reduce((m, p) => Math.max(m, p.odometerKm), 0);
    totalDistanceKm = Math.max(0, maxOdo - minOdo);
  } else if (odometerSeries.length === 1 && vehicle && !from && !to) {
    totalDistanceKm = Math.max(0, odometerSeries[0].odometerKm - vehicle.initialOdometerKm);
  } else {
    const fuelDist = filteredFuel.reduce((s, l) => s + (l.computedDistanceKm ?? 0), 0);
    const tripDist = trips.reduce((s, t) => s + getTripDistance(t), 0);
    totalDistanceKm = Math.round(Math.max(fuelDist, tripDist));
  }

  const perDay = (val: number) => (spanDays > 0 ? round2(val / spanDays) : null);
  const perKm = (val: number) => (totalDistanceKm > 0 ? round3(val / totalDistanceKm) : null);

  const balanceTotal = round2(activeIncome - activeCost);

  const balanceKpi: KpiMetric = {
    total: balanceTotal,
    perDay: perDay(balanceTotal),
    perKm: perKm(balanceTotal),
  };

  const distanceKpi: DistanceKpiMetric = {
    total: totalDistanceKm,
    perDay: spanDays > 0 && totalDistanceKm > 0 ? Math.round((totalDistanceKm / spanDays) * 10) / 10 : null,
    perEntry:
      totalEntriesCount > 0 && totalDistanceKm > 0
        ? Math.round((totalDistanceKm / totalEntriesCount) * 10) / 10
        : null,
  };

  const costKpi: KpiMetric = {
    total: activeCost,
    perDay: perDay(activeCost),
    perKm: perKm(activeCost),
  };

  const incomeKpi: KpiMetric = {
    total: activeIncome,
    perDay: perDay(activeIncome),
    perKm: perKm(activeIncome),
  };

  // Fuel highlights
  const totalLiters = round2(filteredFuel.reduce((s, l) => s + l.liters, 0));
  const validCons = filteredFuel
    .map((l) => l.computedConsumptionL100)
    .filter((v): v is number => v !== null && v > 0);
  const avgConsumptionL100 =
    validCons.length > 0
      ? round2(validCons.reduce((s, v) => s + v, 0) / validCons.length)
      : null;
  const avgPricePerLiter = totalLiters > 0 ? round3(fuelCost / totalLiters) : null;

  // Monthly Stacked Bar Series
  const monthMap = new Map<string, MonthlyReportPoint>();
  const ensureMonth = (monthKey: string): MonthlyReportPoint => {
    let m = monthMap.get(monthKey);
    if (!m) {
      m = {
        monthKey,
        shortLabel: shortMonthLabel(monthKey),
        fullLabel: formatMonthTitle(monthKey),
        fuel: 0,
        expense: 0,
        service: 0,
        income: 0,
        totalCost: 0,
        net: 0,
        distanceKm: 0,
        count: 0,
      };
      monthMap.set(monthKey, m);
    }
    return m;
  };

  if (tab === 'general' || tab === 'refuel') {
    for (const f of filteredFuel) {
      const m = ensureMonth(f.dateTime.slice(0, 7));
      m.fuel = round2(m.fuel + f.totalCost);
      m.distanceKm += f.computedDistanceKm ?? 0;
      m.count += 1;
    }
  }
  if (tab === 'general' || tab === 'expense') {
    for (const e of expenses) {
      const m = ensureMonth(e.dateTime.slice(0, 7));
      m.expense = round2(m.expense + (e.amount ?? 0));
      m.count += 1;
    }
  }
  if (tab === 'general' || tab === 'service') {
    for (const s of services) {
      const m = ensureMonth(s.dateTime.slice(0, 7));
      m.service = round2(m.service + (s.amount ?? 0));
      m.count += 1;
    }
  }
  if (tab === 'general' || tab === 'income') {
    for (const i of incomes) {
      const m = ensureMonth(i.dateTime.slice(0, 7));
      m.income = round2(m.income + (i.amount ?? 0));
      m.count += 1;
    }
  }
  if (tab === 'trip') {
    for (const t of trips) {
      const m = ensureMonth(t.dateTime.slice(0, 7));
      m.distanceKm = Math.round(m.distanceKm + getTripDistance(t));
      m.count += 1;
    }
  }
  if (tab === 'general') {
    for (const o of odometers) {
      const m = ensureMonth(o.dateTime.slice(0, 7));
      m.count += 1;
    }
  }

  const monthlySeries = Array.from(monthMap.values())
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
    .map((m) => {
      const totalCost = round2(m.fuel + m.expense + m.service);
      return {
        ...m,
        totalCost,
        net: round2(m.income - totalCost),
      };
    });

  // Donut Chart Slices
  let donutTitle = 'Κατανομή κόστους';
  let donutUnit: 'eur' | 'km' = 'eur';
  const rawSlices: Array<{ id: string; label: string; value: number; color: string; count: number }> =
    [];

  if (tab === 'general') {
    donutTitle = 'Σύγκριση κόστους ανά κατηγορία';
    if (fuelCost > 0) {
      rawSlices.push({
        id: 'fuel',
        label: 'Ανεφοδιασμοί',
        value: fuelCost,
        color: ENTRY_VISUAL_META.refuel.color,
        count: filteredFuel.length,
      });
    }
    if (expenseCost > 0) {
      rawSlices.push({
        id: 'expense',
        label: 'Δαπάνες',
        value: expenseCost,
        color: ENTRY_VISUAL_META.expense.color,
        count: expenses.length,
      });
    }
    if (serviceCost > 0) {
      rawSlices.push({
        id: 'service',
        label: 'Επισκευές',
        value: serviceCost,
        color: ENTRY_VISUAL_META.service.color,
        count: services.length,
      });
    }
  } else if (tab === 'refuel') {
    // Group by station if multiple stations exist, otherwise by fuel type
    const stationIds = new Set(filteredFuel.map((f) => f.stationId || 'unknown'));
    const groupByStation = stationIds.size > 1;
    donutTitle = groupByStation ? 'Κόστος ανά βενζινάδικο' : 'Κόστος ανά τύπο καυσίμου';
    const acc = new Map<string, { label: string; value: number; color?: string; count: number }>();

    for (const f of filteredFuel) {
      const key = groupByStation ? f.stationId || 'other_st' : f.fuelTypeId || 'other_ft';
      const cat = catalogById.get(key);
      const label = cat?.name ?? (groupByStation ? 'Άλλο βενζινάδικο' : 'Καύσιμο');
      const prev = acc.get(key) ?? { label, value: 0, color: cat?.color, count: 0 };
      prev.value = round2(prev.value + f.totalCost);
      prev.count += 1;
      acc.set(key, prev);
    }

    Array.from(acc.entries()).forEach(([id, v], idx) => {
      rawSlices.push({
        id,
        label: v.label,
        value: v.value,
        color: v.color || FALLBACK_PALETTE[idx % FALLBACK_PALETTE.length],
        count: v.count,
      });
    });
  } else if (tab === 'expense' || tab === 'service' || tab === 'income') {
    const sourceList = tab === 'expense' ? expenses : tab === 'service' ? services : incomes;
    donutTitle =
      tab === 'expense'
        ? 'Δαπάνες ανά κατηγορία'
        : tab === 'service'
          ? 'Επισκευές ανά τύπο'
          : 'Έσοδα ανά κατηγορία';
    const acc = new Map<string, { label: string; value: number; color?: string; count: number }>();

    for (const item of sourceList) {
      const key = item.categoryId || 'uncategorized';
      const cat = catalogById.get(key);
      const label = cat?.name ?? 'Χωρίς κατηγορία';
      const prev = acc.get(key) ?? { label, value: 0, color: cat?.color, count: 0 };
      prev.value = round2(prev.value + (item.amount ?? 0));
      prev.count += 1;
      acc.set(key, prev);
    }

    Array.from(acc.entries()).forEach(([id, v], idx) => {
      if (v.value > 0) {
        rawSlices.push({
          id,
          label: v.label,
          value: v.value,
          color: v.color || FALLBACK_PALETTE[idx % FALLBACK_PALETTE.length],
          count: v.count,
        });
      }
    });
  } else if (tab === 'trip') {
    donutTitle = 'Απόσταση διαδρομών ανά σκοπό';
    donutUnit = 'km';
    const acc = new Map<string, { label: string; value: number; count: number }>();
    for (const t of trips) {
      const pKey = typeof t.metadata?.purpose === 'string' ? t.metadata.purpose : 'personal';
      const label = getTripPurposeLabel(pKey);
      const prev = acc.get(pKey) ?? { label, value: 0, count: 0 };
      prev.value += getTripDistance(t);
      prev.count += 1;
      acc.set(pKey, prev);
    }
    const tripColors: Record<string, string> = {
      personal: '#1E88E5',
      business: '#006978',
      travel: '#F57C00',
    };
    Array.from(acc.entries()).forEach(([id, v], idx) => {
      if (v.value > 0) {
        rawSlices.push({
          id,
          label: v.label,
          value: Math.round(v.value),
          color: tripColors[id] ?? FALLBACK_PALETTE[idx % FALLBACK_PALETTE.length],
          count: v.count,
        });
      }
    });
  }

  rawSlices.sort((a, b) => b.value - a.value);
  const donutTotal = round2(rawSlices.reduce((s, r) => s + r.value, 0));
  const donutSlices: DonutSlice[] = rawSlices.map((s) => ({
    ...s,
    pct: donutTotal > 0 ? Math.round((s.value / donutTotal) * 1000) / 10 : 0,
  }));

  return {
    tab,
    totalEntriesCount,
    spanDays,
    balanceKpi,
    distanceKpi,
    costKpi,
    incomeKpi,
    fuelHighlights: {
      totalLiters,
      avgConsumptionL100,
      avgPricePerLiter,
      refuelCount: filteredFuel.length,
    },
    monthlySeries,
    donutTitle,
    donutUnit,
    donutTotal,
    donutSlices,
    odometerSeries,
  };
}
