import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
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
import type { CatalogItem, FuelLog, Reminder, Vehicle } from '../types/models';
import {
  buildMonthlyFuelSummaries,
  enrichFuelLogs,
  estimateNextRefuel,
} from '../lib/fuelMath';
import {
  formatConsumption,
  formatCurrency,
  formatDateShort,
  formatKm,
  formatLiters,
  formatNumber,
  formatPricePerLiter,
  formatTime,
  formatWeekdayDay,
} from '../lib/format';
import { clearDemoEntries } from '../db/seed';
import { useAppStore } from '../store/useAppStore';

interface HistoryPageProps {
  activeVehicle: Vehicle | null;
  fuelLogs: FuelLog[];
  reminders: Reminder[];
  catalogs: CatalogItem[];
}

export function HistoryPage({
  activeVehicle,
  fuelLogs,
  reminders,
  catalogs,
}: HistoryPageProps) {
  const { searchQuery, openEditRefuel, openNewRefuel, showToast } = useAppStore();

  const catalogById = useMemo(
    () => new Map(catalogs.map((c) => [c.id, c])),
    [catalogs]
  );

  const enrichedAll = useMemo(() => enrichFuelLogs(fuelLogs), [fuelLogs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return enrichedAll;
    return enrichedAll.filter((l) => {
      const station = l.stationId ? catalogById.get(l.stationId)?.name ?? '' : '';
      const fuelType = catalogById.get(l.fuelTypeId)?.name ?? '';
      const payment = l.paymentMethodId ? catalogById.get(l.paymentMethodId)?.name ?? '' : '';
      const haystack = [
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
  }, [enrichedAll, searchQuery, catalogById]);

  const monthlySummaries = useMemo(
    () => buildMonthlyFuelSummaries(filteredLogs),
    [filteredLogs]
  );

  const nextRefuel = useMemo(
    () => estimateNextRefuel(enrichedAll, activeVehicle),
    [enrichedAll, activeVehicle]
  );

  const hasDemoData = useMemo(
    () => fuelLogs.some((l) => l.isDemo) || reminders.some((r) => r.isDemo),
    [fuelLogs, reminders]
  );

  const activeReminders = useMemo(
    () => reminders.filter((r) => !r.deletedAt && !r.isCompleted),
    [reminders]
  );

  const handleClearDemo = async () => {
    if (!window.confirm('Να διαγραφούν όλα τα δοκιμαστικά (demo) δεδομένα; Θα κρατήσετε το όχημά σας καθαρό.')) {
      return;
    }
    const count = await clearDemoEntries();
    showToast(`Διαγράφηκαν ${count} demo καταχωρήσεις.`, 'info');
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

      {/* Search result count */}
      {searchQuery.trim() && (
        <div className="text-xs font-medium text-secondary px-1">
          Αποτελέσματα για «<span className="text-primary font-semibold">{searchQuery.trim()}</span>»: {filteredLogs.length}
        </div>
      )}

      {/* Empty State */}
      {monthlySummaries.length === 0 ? (
        <div className="bg-card rounded-3xl border border-subtle p-8 text-center my-6">
          <div className="w-16 h-16 rounded-2xl bg-[#F57C00]/15 text-[#F57C00] flex items-center justify-center mx-auto mb-4">
            <Fuel className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-bold text-primary">
            {searchQuery.trim() ? 'Δεν βρέθηκαν καταχωρήσεις' : 'Κανένας ανεφοδιασμός ακόμα'}
          </h3>
          <p className="text-sm text-secondary mt-1.5 max-w-sm mx-auto">
            {searchQuery.trim()
              ? 'Δοκιμάστε διαφορετικό όρο αναζήτησης ή καθαρίστε το φίλτρο.'
              : 'Καταχωρήστε τον πρώτο σας ανεφοδιασμό για να δείτε κατανάλωση L/100km, απόσταση/ημέρα και μηνιαία στατιστικά.'}
          </p>
          {!searchQuery.trim() && (
            <button
              type="button"
              onClick={openNewRefuel}
              className="mt-5 px-5 py-2.5 rounded-xl bg-petrol text-white font-semibold text-sm hover:brightness-110 active:scale-95 transition-all"
            >
              + Νέος ανεφοδιασμός
            </button>
          )}
        </div>
      ) : (
        /* Monthly Timeline with Road Line on Left */
        <div className="space-y-6">
          {monthlySummaries.map((month) => {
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
                        ({month.refuelCount})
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
                      <div className="text-[11px] text-muted font-medium">Σύνολο μήνα</div>
                      <div className="text-base font-bold text-primary mt-0.5">
                        {formatCurrency(month.totalCost)}
                      </div>
                      <div className="text-[11px] text-secondary mt-0.5">
                        {formatLiters(month.totalLiters)}
                      </div>
                    </div>

                    <div className="p-3 border-l border-subtle sm:border-l-0">
                      <div className="text-[11px] text-muted font-medium">Απόσταση</div>
                      <div className="text-base font-bold text-primary mt-0.5">
                        {month.totalDistanceKm > 0
                          ? formatKm(month.totalDistanceKm)
                          : '—'}
                      </div>
                      <div className="text-[11px] text-secondary mt-0.5">
                        {month.distancePerDay !== null
                          ? `${formatNumber(month.distancePerDay, 1)} χλμ/ημέρα`
                          : 'Χρειάζεται προηγ. μέτρηση'}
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
                        {month.totalDistanceKm > 0
                          ? `${formatNumber(month.totalCost / month.totalDistanceKm, 3)} €/χλμ`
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

                  {month.entries.map((entry) => {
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
                        {/* Icon node on road line */}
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
                            {/* Left details */}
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

                            {/* Right amount */}
                            <div className="text-right shrink-0">
                              <div className="text-base font-bold text-primary">
                                {formatCurrency(entry.totalCost)}
                              </div>
                              <div className="text-[11px] text-secondary font-medium">
                                {formatLiters(entry.liters)} × {formatPricePerLiter(entry.pricePerLiter)}
                              </div>
                            </div>
                          </div>

                          {/* Bottom metrics row */}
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
