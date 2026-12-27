import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Building2,
  CalendarDays,
  CloudUpload,
  Droplets,
  Fuel,
  Gauge,
  MapPin,
  Minus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import type {
  CatalogItem,
  EnrichedFuelLog,
  FuelLog,
  GenericEntry,
  Reminder,
  Vehicle,
} from '../types/models';
import {
  buildMonthlyFuelSummaries,
  enrichFuelLogs,
  estimateNextRefuel,
} from '../lib/fuelMath';
import {
  ENTRY_VISUAL_META,
  getTripPurposeLabel,
  isActiveEntryFormType,
  type TimelineCategory,
} from '../lib/entryMeta';
import {
  formatConsumption,
  formatCurrency,
  formatDateShort,
  formatKm,
  formatLiters,
  formatMonthTitle,
  formatNumber,
  formatPricePerLiter,
  formatTime,
  formatWeekdayDay,
} from '../lib/format';
import { isDemoRecord } from '../db/seed';
import { useAppStore } from '../store/useAppStore';

interface HistoryPageProps {
  activeVehicle: Vehicle | null;
  fuelLogs: FuelLog[];
  entries: GenericEntry[];
  reminders: Reminder[];
  catalogs: CatalogItem[];
}

type TimelineFilter = 'all' | TimelineCategory;

type TimelineItem =
  | { kind: 'fuel'; id: string; dateTime: string; odometerKm: number; log: EnrichedFuelLog }
  | { kind: 'entry'; id: string; dateTime: string; odometerKm: number; entry: GenericEntry };

interface MonthlyTimelineGroup {
  monthKey: string;
  label: string;
  totalExpenses: number;
  totalIncome: number;
  totalLiters: number;
  totalDistanceKm: number;
  distancePerDay: number | null;
  avgConsumptionL100: number | null;
  avgPricePerLiter: number | null;
  efficiencyDeltaL100: number | null;
  efficiencyDeltaPct: number | null;
  previousMonthLabel: string | null;
  items: TimelineItem[];
}

const FILTER_OPTIONS: Array<{ key: TimelineFilter; label: string; color?: string }> = [
  { key: 'all', label: 'Όλα' },
  { key: 'refuel', label: 'Ανεφοδιασμός', color: ENTRY_VISUAL_META.refuel.color },
  { key: 'expense', label: 'Δαπάνη', color: ENTRY_VISUAL_META.expense.color },
  { key: 'service', label: 'Επισκευή', color: ENTRY_VISUAL_META.service.color },
  { key: 'income', label: 'Έσοδο', color: ENTRY_VISUAL_META.income.color },
  { key: 'trip', label: 'Διαδρομή', color: ENTRY_VISUAL_META.trip.color },
  { key: 'odometer', label: 'Χιλιομετρητής', color: ENTRY_VISUAL_META.odometer.color },
];

export function HistoryPage({
  activeVehicle,
  fuelLogs,
  entries,
  reminders,
  catalogs,
}: HistoryPageProps) {
  const {
    searchQuery,
    openEditRefuel,
    openEditEntry,
    setQuickAddOpen,
    setDemoCleanupOpen,
  } = useAppStore();

  const [typeFilter, setTypeFilter] = useState<TimelineFilter>('all');

  const catalogById = useMemo(
    () => new Map(catalogs.map((c) => [c.id, c])),
    [catalogs]
  );

  const enrichedAllFuel = useMemo(() => enrichFuelLogs(fuelLogs), [fuelLogs]);

  const activeEntries = useMemo(
    () => entries.filter((e) => !e.deletedAt && isActiveEntryFormType(e.type)),
    [entries]
  );

  const filteredFuel = useMemo(() => {
    if (typeFilter !== 'all' && typeFilter !== 'refuel') return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return enrichedAllFuel;
    return enrichedAllFuel.filter((l) => {
      const station = l.stationId ? catalogById.get(l.stationId)?.name ?? '' : '';
      const fuelType = catalogById.get(l.fuelTypeId)?.name ?? '';
      const payment = l.paymentMethodId ? catalogById.get(l.paymentMethodId)?.name ?? '' : '';
      const haystack = [
        'ανεφοδιασμός',
        station,
        fuelType,
        payment,
        l.driver ?? '',
        l.notes ?? '',
        String(l.odometerKm),
        formatDateShort(l.dateTime),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [enrichedAllFuel, searchQuery, catalogById, typeFilter]);

  const filteredEntries = useMemo(() => {
    const byType =
      typeFilter === 'all'
        ? activeEntries
        : typeFilter === 'refuel'
          ? []
          : activeEntries.filter((e) => e.type === typeFilter);

    const q = searchQuery.trim().toLowerCase();
    if (!q) return byType;
    return byType.filter((e) => {
      const meta = isActiveEntryFormType(e.type) ? ENTRY_VISUAL_META[e.type] : null;
      const cat = e.categoryId ? catalogById.get(e.categoryId)?.name ?? '' : '';
      const vendor = e.vendorId ? catalogById.get(e.vendorId)?.name ?? '' : '';
      const payment = e.paymentMethodId ? catalogById.get(e.paymentMethodId)?.name ?? '' : '';
      const md = e.metadata ?? {};
      const haystack = [
        meta?.label ?? e.type,
        cat,
        vendor,
        payment,
        e.driver ?? '',
        e.notes ?? '',
        e.odometerKm !== undefined ? String(e.odometerKm) : '',
        e.amount !== undefined ? String(e.amount) : '',
        typeof md.place === 'string' ? md.place : '',
        typeof md.workshopName === 'string' ? md.workshopName : '',
        typeof md.parts === 'string' ? md.parts : '',
        typeof md.source === 'string' ? md.source : '',
        typeof md.origin === 'string' ? md.origin : '',
        typeof md.destination === 'string' ? md.destination : '',
        formatDateShort(e.dateTime),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [activeEntries, searchQuery, catalogById, typeFilter]);

  const monthlyGroups = useMemo<MonthlyTimelineGroup[]>(() => {
    const fuelMonthSummaries = buildMonthlyFuelSummaries(filteredFuel);
    const fuelSummaryByMonth = new Map(fuelMonthSummaries.map((m) => [m.monthKey, m]));

    const itemsByMonth = new Map<string, TimelineItem[]>();
    const addItem = (item: TimelineItem) => {
      const key = item.dateTime.slice(0, 7);
      const list = itemsByMonth.get(key) ?? [];
      list.push(item);
      itemsByMonth.set(key, list);
    };

    for (const log of filteredFuel) {
      addItem({
        kind: 'fuel',
        id: log.id,
        dateTime: log.dateTime,
        odometerKm: log.odometerKm,
        log,
      });
    }
    for (const entry of filteredEntries) {
      addItem({
        kind: 'entry',
        id: entry.id,
        dateTime: entry.dateTime,
        odometerKm: entry.odometerKm ?? 0,
        entry,
      });
    }

    const sortedMonths = Array.from(itemsByMonth.keys()).sort((a, b) => b.localeCompare(a));

    return sortedMonths.map((monthKey) => {
      const items = (itemsByMonth.get(monthKey) ?? []).sort((a, b) => {
        const dt = b.dateTime.localeCompare(a.dateTime);
        if (dt !== 0) return dt;
        return b.odometerKm - a.odometerKm;
      });

      const fuelSum = fuelSummaryByMonth.get(monthKey);
      let expenseTotal = fuelSum?.totalCost ?? 0;
      let incomeTotal = 0;
      let tripDistTotal = 0;

      for (const item of items) {
        if (item.kind !== 'entry') continue;
        const { entry } = item;
        if ((entry.type === 'expense' || entry.type === 'service') && entry.amount) {
          expenseTotal += entry.amount;
        } else if (entry.type === 'income' && entry.amount) {
          incomeTotal += entry.amount;
        } else if (entry.type === 'trip') {
          const dist = typeof entry.metadata?.distanceKm === 'number' ? entry.metadata.distanceKm : 0;
          tripDistTotal += dist;
        }
      }

      const totalDistanceKm =
        fuelSum && fuelSum.totalDistanceKm > 0 ? fuelSum.totalDistanceKm : Math.round(tripDistTotal);

      const [year, month] = monthKey.split('-').map(Number);
      const daysInMonth = new Date(year, month, 0).getDate();
      const now = new Date();
      const isCurrentMonth = now.getFullYear() === year && now.getMonth() + 1 === month;
      const daysCovered = isCurrentMonth ? Math.max(1, now.getDate()) : daysInMonth;
      const distancePerDay =
        fuelSum?.distancePerDay ??
        (totalDistanceKm > 0 ? Math.round((totalDistanceKm / daysCovered) * 10) / 10 : null);

      return {
        monthKey,
        label: fuelSum?.label ?? formatMonthTitle(monthKey),
        totalExpenses: Math.round((expenseTotal + Number.EPSILON) * 100) / 100,
        totalIncome: Math.round((incomeTotal + Number.EPSILON) * 100) / 100,
        totalLiters: fuelSum?.totalLiters ?? 0,
        totalDistanceKm,
        distancePerDay,
        avgConsumptionL100: fuelSum?.avgConsumptionL100 ?? null,
        avgPricePerLiter: fuelSum?.avgPricePerLiter ?? null,
        efficiencyDeltaL100: fuelSum?.efficiencyDeltaL100 ?? null,
        efficiencyDeltaPct: fuelSum?.efficiencyDeltaPct ?? null,
        previousMonthLabel: fuelSum?.previousMonthLabel ?? null,
        items,
      };
    });
  }, [filteredFuel, filteredEntries]);

  const totalFilteredCount = filteredFuel.length + filteredEntries.length;

  const nextRefuel = useMemo(
    () => estimateNextRefuel(enrichedAllFuel, activeVehicle),
    [enrichedAllFuel, activeVehicle]
  );

  const hasDemoData = useMemo(
    () =>
      (activeVehicle ? isDemoRecord(activeVehicle) : false) ||
      fuelLogs.some(isDemoRecord) ||
      entries.some(isDemoRecord) ||
      reminders.some(isDemoRecord),
    [activeVehicle, fuelLogs, entries, reminders]
  );

  const activeReminders = useMemo(
    () => reminders.filter((r) => !r.deletedAt && !r.isCompleted),
    [reminders]
  );

  const handleClearDemo = () => {
    setDemoCleanupOpen(true);
  };

  return (
    <div className="max-w-3xl mx-auto px-3.5 sm:px-5 pt-4 pb-28 lg:pb-12 space-y-4">
      {/* Horizontal Reminder & Next Refuel Cards */}
      {(nextRefuel || activeReminders.length > 0) && (
        <section aria-label="Υπενθυμίσεις και εκτιμήσεις">
          <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-3.5 px-3.5 sm:mx-0 sm:px-0 snap-x">
            {nextRefuel && (
              <article className="snap-start shrink-0 w-[264px] bg-card rounded-2xl p-3.5 border border-subtle flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#F57C00]/15 text-[#F57C00] flex items-center justify-center shrink-0">
                      <Fuel className="w-[18px] h-[18px]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-muted uppercase tracking-wide">
                        Επόμενος ανεφοδιασμός
                      </div>
                      <div className="text-sm font-bold text-primary truncate">
                        {nextRefuel.estimatedDays !== null
                          ? nextRefuel.estimatedDays === 0
                            ? 'Σύντομα (σήμερα)'
                            : `Σε ~${nextRefuel.estimatedDays} ημέρες`
                          : 'Υπολογισμός...'}
                      </div>
                    </div>
                  </div>
                  {nextRefuel.avgConsumptionL100 !== null && (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-petrol-soft text-[#006978] dark:text-[#4dd0e1] shrink-0">
                      {formatNumber(nextRefuel.avgConsumptionL100, 1)} L/100
                    </span>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="h-2 rounded-full bg-elevated overflow-hidden border border-subtle/60">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(6, nextRefuel.progressPct)}%`,
                        backgroundColor: nextRefuel.progressPct >= 85 ? '#E53935' : '#F57C00',
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-secondary">
                    <span>
                      {nextRefuel.estimatedKmRemaining !== null
                        ? `Υπόλοιπο ~${formatNumber(nextRefuel.estimatedKmRemaining, 0)} χλμ`
                        : '—'}
                    </span>
                    <span>
                      {nextRefuel.avgKmPerDay !== null
                        ? `${formatNumber(nextRefuel.avgKmPerDay, 0)} χλμ/ημ.`
                        : ''}
                    </span>
                  </div>
                </div>
              </article>
            )}

            {activeReminders.map((rem) => {
              const currentOdo = activeVehicle?.currentOdometerKm ?? 0;
              const kmRemaining =
                rem.dueOdometerKm !== undefined ? rem.dueOdometerKm - currentOdo : null;
              const daysRemaining = rem.dueDate
                ? differenceInCalendarDays(parseISO(rem.dueDate), new Date())
                : null;
              const isOverdue =
                (kmRemaining !== null && kmRemaining < 0) ||
                (daysRemaining !== null && daysRemaining < 0);

              return (
                <article
                  key={rem.id}
                  className={`snap-start shrink-0 w-[252px] bg-card rounded-2xl p-3.5 border flex flex-col justify-between gap-2 ${
                    isOverdue ? 'border-red-500/50 bg-red-500/[0.04]' : 'border-subtle'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isOverdue
                          ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                          : 'bg-[#5E35B1]/15 text-[#5E35B1] dark:text-[#b39ddb]'
                      }`}
                    >
                      {isOverdue ? (
                        <AlertTriangle className="w-[18px] h-[18px]" />
                      ) : (
                        <Bell className="w-[18px] h-[18px]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-muted uppercase tracking-wide">
                        Υπενθύμιση
                      </div>
                      <div className="text-sm font-bold text-primary truncate">{rem.title}</div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs gap-2">
                    {kmRemaining !== null ? (
                      <span
                        className={`font-semibold ${
                          isOverdue ? 'text-red-600 dark:text-red-400' : 'text-secondary'
                        }`}
                      >
                        {kmRemaining < 0
                          ? `Καθυστέρηση ${formatKm(Math.abs(kmRemaining))}`
                          : `Σε ${formatKm(kmRemaining)}`}
                      </span>
                    ) : daysRemaining !== null ? (
                      <span
                        className={`font-semibold ${
                          isOverdue ? 'text-red-600 dark:text-red-400' : 'text-secondary'
                        }`}
                      >
                        {daysRemaining < 0
                          ? `Καθυστέρηση ${Math.abs(daysRemaining)} ημ.`
                          : daysRemaining === 0
                            ? 'Σήμερα'
                            : `Σε ${daysRemaining} ημέρες`}
                      </span>
                    ) : (
                      <span className="text-muted">Χωρίς στόχο</span>
                    )}
                    {rem.dueOdometerKm && (
                      <span className="text-[11px] text-muted">
                        στα {formatNumber(rem.dueOdometerKm, 0)}
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Demo Data Notice */}
      {hasDemoData && !searchQuery && (
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-amber-500/12 border border-amber-500/25 text-xs">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 min-w-0">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span className="leading-snug">
              Εμφανίζονται <strong>δοκιμαστικά δεδομένα</strong> για να δείτε τα Pro στατιστικά.
            </span>
          </div>
          <button
            type="button"
            onClick={handleClearDemo}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-950 dark:text-amber-100 font-semibold shrink-0 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Εκκαθάριση</span>
          </button>
        </div>
      )}

      {/* Type Filter Chips */}
      <div
        role="group"
        aria-label="Φίλτρο τύπου καταχώρησης"
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 sm:mx-0 sm:px-0 pb-0.5"
      >
        {FILTER_OPTIONS.map((opt) => {
          const active = typeFilter === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              aria-pressed={active}
              onClick={() => setTypeFilter(opt.key)}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                active
                  ? 'bg-petrol text-white border-transparent shadow-xs'
                  : 'bg-card text-secondary border-subtle hover:text-primary hover:border-strong'
              }`}
            >
              {opt.color && (
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: active ? '#ffffff' : opt.color }}
                />
              )}
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      {/* Search result count */}
      {searchQuery.trim() && (
        <div className="text-xs font-medium text-secondary px-1">
          Αποτελέσματα για «<span className="text-primary font-semibold">{searchQuery.trim()}</span>»: {totalFilteredCount}
        </div>
      )}

      {/* Empty State */}
      {monthlyGroups.length === 0 ? (
        <div className="bg-card rounded-3xl border border-subtle p-8 text-center my-6">
          <div className="w-16 h-16 rounded-2xl bg-petrol-soft text-[#006978] dark:text-[#4dd0e1] flex items-center justify-center mx-auto mb-4">
            <Fuel className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-bold text-primary">
            {searchQuery.trim() || typeFilter !== 'all'
              ? 'Δεν βρέθηκαν καταχωρήσεις'
              : 'Καμία καταχώρηση ακόμα'}
          </h3>
          <p className="text-sm text-secondary mt-1.5 max-w-sm mx-auto">
            {searchQuery.trim() || typeFilter !== 'all'
              ? 'Δοκιμάστε διαφορετικό φίλτρο ή καθαρίστε την αναζήτηση.'
              : 'Προσθέστε ανεφοδιασμό, δαπάνη, επισκευή, έσοδο, διαδρομή ή χιλιομετρητή από το κουμπί (+).'}
          </p>
          {!searchQuery.trim() && typeFilter === 'all' && (
            <button
              type="button"
              onClick={() => setQuickAddOpen(true)}
              className="mt-5 px-5 py-2.5 rounded-xl bg-petrol text-white font-semibold text-sm hover:brightness-110 active:scale-95 transition-all"
            >
              + Νέα καταχώρηση
            </button>
          )}
        </div>
      ) : (
        /* Monthly Timeline with Road Line on Left */
        <div className="space-y-6">
          {monthlyGroups.map((month) => {
            const delta = month.efficiencyDeltaL100;
            const deltaPct = month.efficiencyDeltaPct;
            const isImproved = delta !== null && delta < -0.02;
            const isWorse = delta !== null && delta > 0.02;

            return (
              <section key={month.monthKey} className="space-y-3">
                {/* Monthly Pro Summary Card */}
                <div className="bg-card rounded-2xl border border-subtle overflow-hidden">
                  <div className="px-4 py-3 flex items-center justify-between gap-2 bg-petrol-soft border-b border-subtle">
                    <div className="flex items-center gap-2 min-w-0">
                      <CalendarDays className="w-4 h-4 text-[#006978] dark:text-[#4dd0e1] shrink-0" />
                      <h2 className="font-bold text-sm sm:text-[15px] text-primary truncate">
                        {month.label}
                      </h2>
                      <span className="text-[11px] text-secondary font-medium">
                        ({month.items.length})
                      </span>
                    </div>

                    {/* Efficiency comparison vs previous month */}
                    {delta !== null && deltaPct !== null && (
                      <div
                        title={`Σύγκριση με ${month.previousMonthLabel ?? 'προηγούμενο μήνα'}`}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                          isImproved
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : isWorse
                              ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                              : 'bg-slate-500/15 text-secondary'
                        }`}
                      >
                        {isImproved ? (
                          <ArrowDownRight className="w-3.5 h-3.5" />
                        ) : isWorse ? (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        ) : (
                          <Minus className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {delta > 0 ? '+' : ''}
                          {formatNumber(deltaPct, 1)}%
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Pro Stats Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-subtle)]">
                    <div className="p-3">
                      <div className="text-[11px] text-muted font-medium">Έξοδα μήνα</div>
                      <div className="text-base font-bold text-primary mt-0.5">
                        {formatCurrency(month.totalExpenses)}
                      </div>
                      <div className="text-[11px] text-secondary mt-0.5 flex items-center gap-1.5 flex-wrap">
                        {month.totalIncome > 0 ? (
                          <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                            +{formatCurrency(month.totalIncome)} έσοδα
                          </span>
                        ) : month.totalLiters > 0 ? (
                          <span>{formatLiters(month.totalLiters)}</span>
                        ) : (
                          <span>—</span>
                        )}
                      </div>
                    </div>

                    <div className="p-3 border-l border-subtle sm:border-l-0">
                      <div className="text-[11px] text-muted font-medium">Απόσταση</div>
                      <div className="text-base font-bold text-primary mt-0.5">
                        {month.totalDistanceKm > 0 ? formatKm(month.totalDistanceKm) : '—'}
                      </div>
                      <div className="text-[11px] text-secondary mt-0.5">
                        {month.distancePerDay !== null
                          ? `${formatNumber(month.distancePerDay, 1)} χλμ/ημέρα`
                          : 'Χωρίς απόσταση'}
                      </div>
                    </div>

                    <div className="p-3">
                      <div className="text-[11px] text-muted font-medium">Κατανάλωση</div>
                      <div className="text-base font-bold text-[#006978] dark:text-[#4dd0e1] mt-0.5">
                        {month.avgConsumptionL100 !== null
                          ? `${formatNumber(month.avgConsumptionL100, 2)} L/100`
                          : '—'}
                      </div>
                      <div className="text-[11px] text-secondary mt-0.5">
                        {delta !== null
                          ? `${delta > 0 ? '+' : ''}${formatNumber(delta, 2)} από ${month.previousMonthLabel?.split(' ')[0] ?? 'πριν'}`
                          : 'Full-to-full'}
                      </div>
                    </div>

                    <div className="p-3 border-l border-subtle sm:border-l-0">
                      <div className="text-[11px] text-muted font-medium">Μέση τιμή/L</div>
                      <div className="text-base font-bold text-primary mt-0.5">
                        {month.avgPricePerLiter !== null
                          ? formatPricePerLiter(month.avgPricePerLiter)
                          : '—'}
                      </div>
                      <div className="text-[11px] text-secondary mt-0.5">
                        {month.totalDistanceKm > 0 && month.totalExpenses > 0
                          ? `${formatNumber(month.totalExpenses / month.totalDistanceKm, 3)} €/χλμ`
                          : 'Κόστος/χλμ: —'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Vertical Road-Line Timeline Entries */}
                <div className="relative pl-12 sm:pl-14 space-y-2.5">
                  {/* Continuous dashed road line on left */}
                  <div
                    aria-hidden="true"
                    className="absolute left-5 sm:left-6 top-2 bottom-2 w-0.5 road-line-track"
                  />

                  {month.items.map((item) => {
                    if (item.kind === 'fuel') {
                      const entry = item.log;
                      const fuelName = catalogById.get(entry.fuelTypeId)?.name ?? 'Καύσιμο';
                      const stationName = entry.stationId
                        ? catalogById.get(entry.stationId)?.name
                        : undefined;
                      const paymentName = entry.paymentMethodId
                        ? catalogById.get(entry.paymentMethodId)?.name
                        : undefined;
                      const dateParts = formatWeekdayDay(entry.dateTime);

                      return (
                        <div key={entry.id} className="relative">
                          <div
                            aria-hidden="true"
                            className="absolute -left-[46px] sm:-left-[50px] top-3.5 w-9 h-9 rounded-full bg-[#F57C00] text-white flex items-center justify-center shadow-sm ring-4 ring-[var(--surface-canvas)]"
                          >
                            <Fuel className="w-[18px] h-[18px]" />
                          </div>

                          <button
                            type="button"
                            onClick={() => openEditRefuel(entry)}
                            className="w-full text-left bg-card hover:bg-elevated rounded-2xl border border-subtle p-3.5 transition-all active:scale-[0.99] group"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center flex-wrap gap-1.5">
                                  <span className="font-bold text-[15px] text-primary">
                                    Ανεφοδιασμός
                                  </span>
                                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#F57C00]/12 text-[#d96c00] dark:text-[#ffb74d]">
                                    {fuelName}
                                  </span>
                                  {!entry.isFullTank && (
                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-500/15 text-secondary">
                                      Μερικό
                                    </span>
                                  )}
                                  {entry.syncStatus === 'pending' && !entry.isDemo && (
                                    <span
                                      title="Αναμένει συγχρονισμό"
                                      className="text-amber-600 dark:text-amber-400"
                                    >
                                      <CloudUpload className="w-3.5 h-3.5" />
                                    </span>
                                  )}
                                </div>

                                <div className="text-xs text-secondary mt-1 flex items-center flex-wrap gap-x-2.5 gap-y-0.5">
                                  <span className="font-medium">
                                    {dateParts.weekday} {dateParts.day} {dateParts.monthShort},{' '}
                                    {formatTime(entry.dateTime)}
                                  </span>
                                  {stationName && (
                                    <span className="inline-flex items-center gap-1">
                                      <MapPin className="w-3 h-3 text-muted" />
                                      {stationName}
                                    </span>
                                  )}
                                  {paymentName && (
                                    <span className="text-muted">• {paymentName}</span>
                                  )}
                                </div>
                              </div>

                              <div className="text-right shrink-0">
                                <div className="text-base font-bold text-primary">
                                  {formatCurrency(entry.totalCost)}
                                </div>
                                <div className="text-[11px] text-secondary font-medium">
                                  {formatLiters(entry.liters)} ×{' '}
                                  {formatPricePerLiter(entry.pricePerLiter)}
                                </div>
                              </div>
                            </div>

                            <div className="mt-2.5 pt-2.5 border-t border-subtle flex items-center flex-wrap gap-x-4 gap-y-1 text-xs">
                              <span className="inline-flex items-center gap-1 text-secondary font-medium">
                                <Gauge className="w-3.5 h-3.5 text-muted" />
                                {formatKm(entry.odometerKm)}
                                {entry.computedDistanceKm !== null && (
                                  <span className="text-muted">
                                    (+{formatNumber(entry.computedDistanceKm, 0)})
                                  </span>
                                )}
                              </span>

                              {entry.computedConsumptionL100 !== null && (
                                <span className="inline-flex items-center gap-1 font-bold text-[#006978] dark:text-[#4dd0e1]">
                                  <Droplets className="w-3.5 h-3.5" />
                                  {formatConsumption(entry.computedConsumptionL100)}
                                </span>
                              )}

                              {entry.costPerKm !== null && (
                                <span className="text-muted">
                                  {formatNumber(entry.costPerKm, 3)} €/χλμ
                                </span>
                              )}
                            </div>

                            {entry.notes && (
                              <p className="mt-2 text-xs text-muted italic truncate">
                                «{entry.notes}»
                              </p>
                            )}
                          </button>
                        </div>
                      );
                    }

                    // Generic Entry card (expense, service, income, trip, odometer)
                    const entry = item.entry;
                    if (!isActiveEntryFormType(entry.type)) return null;
                    const meta = ENTRY_VISUAL_META[entry.type];
                    const Icon = meta.icon;
                    const dateParts = formatWeekdayDay(entry.dateTime);
                    const categoryName = entry.categoryId
                      ? catalogById.get(entry.categoryId)?.name
                      : undefined;
                    const vendorName = entry.vendorId
                      ? catalogById.get(entry.vendorId)?.name
                      : undefined;
                    const paymentName = entry.paymentMethodId
                      ? catalogById.get(entry.paymentMethodId)?.name
                      : undefined;
                    const md = entry.metadata ?? {};
                    const place = typeof md.place === 'string' ? md.place : undefined;
                    const workshopName =
                      typeof md.workshopName === 'string' ? md.workshopName : undefined;
                    const parts = typeof md.parts === 'string' ? md.parts : undefined;
                    const source = typeof md.source === 'string' ? md.source : undefined;
                    const origin = typeof md.origin === 'string' ? md.origin : undefined;
                    const destination =
                      typeof md.destination === 'string' ? md.destination : undefined;
                    const distanceKm =
                      typeof md.distanceKm === 'number' ? md.distanceKm : undefined;
                    const startOdo =
                      typeof md.startOdometerKm === 'number' ? md.startOdometerKm : undefined;
                    const purposeLabel =
                      entry.type === 'trip' ? getTripPurposeLabel(md.purpose) : undefined;

                    return (
                      <div key={entry.id} className="relative">
                        <div
                          aria-hidden="true"
                          style={{ backgroundColor: meta.color }}
                          className="absolute -left-[46px] sm:-left-[50px] top-3.5 w-9 h-9 rounded-full text-white flex items-center justify-center shadow-sm ring-4 ring-[var(--surface-canvas)]"
                        >
                          <Icon className="w-[18px] h-[18px]" />
                        </div>

                        <button
                          type="button"
                          onClick={() => openEditEntry(entry)}
                          className="w-full text-left bg-card hover:bg-elevated rounded-2xl border border-subtle p-3.5 transition-all active:scale-[0.99]"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center flex-wrap gap-1.5">
                                <span className="font-bold text-[15px] text-primary">
                                  {meta.label}
                                </span>
                                {(categoryName || purposeLabel) && (
                                  <span
                                    className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                                    style={{
                                      backgroundColor: `${meta.color}1F`,
                                      color: meta.color,
                                    }}
                                  >
                                    {categoryName ?? purposeLabel}
                                  </span>
                                )}
                                {entry.syncStatus === 'pending' && !entry.isDemo && (
                                  <span
                                    title="Αναμένει συγχρονισμό"
                                    className="text-amber-600 dark:text-amber-400"
                                  >
                                    <CloudUpload className="w-3.5 h-3.5" />
                                  </span>
                                )}
                              </div>

                              {/* Trip route line */}
                              {entry.type === 'trip' && (origin || destination) && (
                                <div className="mt-1 text-xs font-semibold text-primary flex items-center gap-1.5 flex-wrap">
                                  <span>{origin || 'Αφετηρία'}</span>
                                  <ArrowRight className="w-3.5 h-3.5 text-[#1E88E5] shrink-0" />
                                  <span>{destination || 'Προορισμός'}</span>
                                </div>
                              )}

                              <div className="text-xs text-secondary mt-1 flex items-center flex-wrap gap-x-2.5 gap-y-0.5">
                                <span className="font-medium">
                                  {dateParts.weekday} {dateParts.day} {dateParts.monthShort},{' '}
                                  {formatTime(entry.dateTime)}
                                </span>
                                {(place || workshopName || vendorName || source) && (
                                  <span className="inline-flex items-center gap-1">
                                    {entry.type === 'expense' ? (
                                      <MapPin className="w-3 h-3 text-muted" />
                                    ) : (
                                      <Building2 className="w-3 h-3 text-muted" />
                                    )}
                                    {workshopName || place || source || vendorName}
                                  </span>
                                )}
                                {paymentName && (
                                  <span className="text-muted">• {paymentName}</span>
                                )}
                              </div>
                            </div>

                            {/* Right primary value */}
                            <div className="text-right shrink-0">
                              {entry.type === 'income' && entry.amount !== undefined && (
                                <div className="text-base font-bold text-emerald-700 dark:text-emerald-300">
                                  +{formatCurrency(entry.amount)}
                                </div>
                              )}
                              {(entry.type === 'expense' || entry.type === 'service') &&
                                entry.amount !== undefined && (
                                  <div className="text-base font-bold text-primary">
                                    {formatCurrency(entry.amount)}
                                  </div>
                                )}
                              {entry.type === 'trip' && distanceKm !== undefined && (
                                <div className="text-base font-bold text-[#1E88E5] dark:text-[#64b5f6]">
                                  {formatKm(distanceKm)}
                                </div>
                              )}
                              {entry.type === 'odometer' && entry.odometerKm !== undefined && (
                                <div className="text-base font-bold text-primary">
                                  {formatKm(entry.odometerKm)}
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Bottom details strip */}
                          {(entry.odometerKm !== undefined || parts) && entry.type !== 'odometer' && (
                            <div className="mt-2.5 pt-2.5 border-t border-subtle flex items-center flex-wrap gap-x-4 gap-y-1 text-xs">
                              {entry.odometerKm !== undefined && (
                                <span className="inline-flex items-center gap-1 text-secondary font-medium">
                                  <Gauge className="w-3.5 h-3.5 text-muted" />
                                  {startOdo !== undefined && entry.type === 'trip'
                                    ? `${formatNumber(startOdo, 0)} → ${formatKm(entry.odometerKm)}`
                                    : formatKm(entry.odometerKm)}
                                </span>
                              )}
                              {parts && (
                                <span className="text-muted truncate max-w-full">
                                  {parts}
                                </span>
                              )}
                            </div>
                          )}

                          {entry.notes && (
                            <p className="mt-2 text-xs text-muted italic truncate">
                              «{entry.notes}»
                            </p>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
