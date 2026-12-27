import { useId, useMemo, useRef, useState } from 'react';
import {
  CalendarRange,
  Droplets,
  Euro,
  Fuel,
  Gauge,
  LayoutGrid,
  Receipt,
  Route,
  Scale,
  TrendingDown,
  TrendingUp,
  Wrench,
} from 'lucide-react';
import type { CatalogItem, FuelLog, GenericEntry, Vehicle } from '../types/models';
import {
  computeReportData,
  resolveDateRange,
  type DateRangePreset,
  type ReportTab,
} from '../lib/reportsMath';
import {
  formatConsumption,
  formatCurrency,
  formatKm,
  formatLiters,
  formatNumber,
  formatPricePerLiter,
} from '../lib/format';
import { MonthlyStackedBarChart } from '../components/charts/MonthlyStackedBarChart';
import { CostDonutChart } from '../components/charts/CostDonutChart';
import { OdometerAreaChart } from '../components/charts/OdometerAreaChart';

interface ReportsPageProps {
  activeVehicle: Vehicle | null;
  fuelLogs: FuelLog[];
  entries: GenericEntry[];
  catalogs: CatalogItem[];
}

const REPORT_TABS: Array<{
  key: ReportTab;
  label: string;
  icon: typeof LayoutGrid;
  accent: string;
}> = [
  { key: 'general', label: 'Γενικά', icon: LayoutGrid, accent: '#006978' },
  { key: 'refuel', label: 'Ανεφοδιασμός', icon: Fuel, accent: '#F57C00' },
  { key: 'expense', label: 'Δαπάνη', icon: Receipt, accent: '#E53935' },
  { key: 'income', label: 'Έσοδο', icon: TrendingUp, accent: '#2E7D32' },
  { key: 'service', label: 'Επισκευή', icon: Wrench, accent: '#6D4C41' },
  { key: 'trip', label: 'Διαδρομή', icon: Route, accent: '#1E88E5' },
];

const DATE_PRESETS: Array<{ key: DateRangePreset; label: string }> = [
  { key: 'all', label: 'Όλα' },
  { key: '30d', label: '30 ημ.' },
  { key: '3m', label: '3 μήνες' },
  { key: '6m', label: '6 μήνες' },
  { key: 'this_year', label: 'Φέτος' },
  { key: 'last_year', label: 'Πέρυσι' },
  { key: 'custom', label: 'Εύρος' },
];

export function ReportsPage({
  activeVehicle,
  fuelLogs,
  entries,
  catalogs,
}: ReportsPageProps) {
  const tabsId = useId();
  const [activeTab, setActiveTab] = useState<ReportTab>('general');
  const [preset, setPreset] = useState<DateRangePreset>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const tabButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const resolvedRange = useMemo(
    () => resolveDateRange(preset, customFrom, customTo),
    [preset, customFrom, customTo]
  );

  const report = useMemo(
    () =>
      computeReportData({
        tab: activeTab,
        fuelLogs,
        entries,
        catalogs,
        from: resolvedRange.from,
        to: resolvedRange.to,
        vehicle: activeVehicle,
      }),
    [activeTab, fuelLogs, entries, catalogs, resolvedRange, activeVehicle]
  );

  const selectTab = (tab: ReportTab, index: number) => {
    setActiveTab(tab);
    tabButtonRefs.current[index]?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'nearest',
    });
  };

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx = idx;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % REPORT_TABS.length;
    else if (e.key === 'ArrowLeft')
      nextIdx = (idx - 1 + REPORT_TABS.length) % REPORT_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = REPORT_TABS.length - 1;
    else return;

    e.preventDefault();
    const nextTab = REPORT_TABS[nextIdx];
    selectTab(nextTab.key, nextIdx);
    tabButtonRefs.current[nextIdx]?.focus();
  };

  const activeTabMeta = REPORT_TABS.find((t) => t.key === activeTab) ?? REPORT_TABS[0];

  return (
    <div className="max-w-4xl mx-auto pb-28 lg:pb-12">
      {/* Sticky Drivvo-style Sub-Tabs Bar */}
      <div className="sticky top-16 z-20 bg-nav border-b border-subtle">
        <div
          role="tablist"
          aria-label="Κατηγορίες αναφορών"
          className="flex overflow-x-auto no-scrollbar px-2 sm:px-4 snap-x"
        >
          {REPORT_TABS.map((t, idx) => {
            const Icon = t.icon;
            const selected = activeTab === t.key;
            return (
              <button
                key={t.key}
                ref={(el) => {
                  tabButtonRefs.current[idx] = el;
                }}
                id={`${tabsId}-tab-${t.key}`}
                type="button"
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => selectTab(t.key, idx)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`relative shrink-0 snap-start flex items-center gap-1.5 px-3.5 py-3 text-xs sm:text-[13px] font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-[-2px] ${
                  selected ? 'text-primary' : 'text-muted hover:text-primary'
                }`}
              >
                <Icon
                  className="w-4 h-4 shrink-0"
                  style={{ color: selected ? t.accent : undefined }}
                />
                <span>{t.label}</span>
                {selected && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-2 bottom-0 h-[3px] rounded-t-full"
                    style={{ backgroundColor: t.accent }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Tab Panel */}
      <div
        role="tabpanel"
        aria-labelledby={`${tabsId}-tab-${activeTab}`}
        className="px-3.5 sm:px-5 pt-4 space-y-4"
      >
        {/* Date Range Filter Bar + Total Entries Counter */}
        <section className="bg-card rounded-2xl border border-subtle p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-petrol-soft text-[#006978] dark:text-[#4dd0e1] flex items-center justify-center shrink-0">
                <CalendarRange className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-primary truncate">
                  {resolvedRange.label}
                </div>
                <div className="text-[11px] text-muted">
                  Διάστημα {formatNumber(report.spanDays, 0)} ημερών
                </div>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-petrol-soft text-[#006978] dark:text-[#4dd0e1] shrink-0">
              <span>{report.totalEntriesCount}</span>
              <span className="font-medium">
                {report.totalEntriesCount === 1 ? 'καταχώρηση' : 'καταχωρήσεις'}
              </span>
            </span>
          </div>

          {/* Preset pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {DATE_PRESETS.map((p) => {
              const active = preset === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPreset(p.key)}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-petrol text-white border-transparent'
                      : 'bg-elevated text-secondary border-subtle hover:text-primary'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          {/* Custom date inputs */}
          {preset === 'custom' && (
            <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-subtle">
              <div>
                <label
                  htmlFor={`${tabsId}-from`}
                  className="block text-[11px] font-semibold text-secondary mb-1"
                >
                  Από ημερομηνία
                </label>
                <input
                  id={`${tabsId}-from`}
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-subtle bg-elevated text-primary text-xs font-medium outline-none focus:border-strong"
                />
              </div>
              <div>
                <label
                  htmlFor={`${tabsId}-to`}
                  className="block text-[11px] font-semibold text-secondary mb-1"
                >
                  Έως ημερομηνία
                </label>
                <input
                  id={`${tabsId}-to`}
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-subtle bg-elevated text-primary text-xs font-medium outline-none focus:border-strong"
                />
              </div>
            </div>
          )}
        </section>

        {/* 4 Drivvo KPI Cards: Υπόλοιπο, Απόσταση, Κόστος, Έσοδο */}
        <section aria-label="Βασικοί δείκτες KPI" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {/* 1. Υπόλοιπο */}
          <article className="bg-card rounded-2xl border border-subtle p-3.5 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted">Υπόλοιπο</span>
              <span className="w-8 h-8 rounded-xl bg-petrol-soft text-[#006978] dark:text-[#4dd0e1] flex items-center justify-center shrink-0">
                <Scale className="w-4 h-4" />
              </span>
            </div>
            <div
              className={`text-lg sm:text-xl font-bold leading-tight ${
                report.balanceKpi.total > 0
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : report.balanceKpi.total < 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-primary'
              }`}
            >
              {report.balanceKpi.total > 0 ? '+' : ''}
              {formatCurrency(report.balanceKpi.total)}
            </div>
            <div className="pt-2 border-t border-subtle flex items-center justify-between text-[11px] text-secondary gap-1">
              <span>
                {report.balanceKpi.perDay !== null
                  ? `${formatCurrency(report.balanceKpi.perDay)}/ημ.`
                  : '—'}
              </span>
              <span>
                {report.balanceKpi.perKm !== null
                  ? `${formatNumber(report.balanceKpi.perKm, 3)} €/χλμ`
                  : '—'}
              </span>
            </div>
          </article>

          {/* 2. Απόσταση */}
          <article className="bg-card rounded-2xl border border-subtle p-3.5 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted">Απόσταση</span>
              <span className="w-8 h-8 rounded-xl bg-[#1E88E5]/15 text-[#1E88E5] dark:text-[#64b5f6] flex items-center justify-center shrink-0">
                <Gauge className="w-4 h-4" />
              </span>
            </div>
            <div className="text-lg sm:text-xl font-bold text-primary leading-tight">
              {report.distanceKpi.total > 0 ? formatKm(report.distanceKpi.total) : '0 χλμ'}
            </div>
            <div className="pt-2 border-t border-subtle flex items-center justify-between text-[11px] text-secondary gap-1">
              <span>
                {report.distanceKpi.perDay !== null
                  ? `${formatNumber(report.distanceKpi.perDay, 1)} χλμ/ημ.`
                  : '0 χλμ/ημ.'}
              </span>
              <span>
                {report.distanceKpi.perEntry !== null
                  ? `${formatNumber(report.distanceKpi.perEntry, 0)} χλμ/κατ.`
                  : '—'}
              </span>
            </div>
          </article>

          {/* 3. Κόστος */}
          <article className="bg-card rounded-2xl border border-subtle p-3.5 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted">
                {activeTab === 'general' ? 'Κόστος' : `Κόστος (${activeTabMeta.label})`}
              </span>
              <span className="w-8 h-8 rounded-xl bg-[#E53935]/15 text-[#E53935] dark:text-[#ef9a9a] flex items-center justify-center shrink-0">
                <TrendingDown className="w-4 h-4" />
              </span>
            </div>
            <div className="text-lg sm:text-xl font-bold text-primary leading-tight">
              {formatCurrency(report.costKpi.total)}
            </div>
            <div className="pt-2 border-t border-subtle flex items-center justify-between text-[11px] text-secondary gap-1">
              <span>
                {report.costKpi.perDay !== null
                  ? `${formatCurrency(report.costKpi.perDay)}/ημ.`
                  : '—'}
              </span>
              <span>
                {report.costKpi.perKm !== null
                  ? `${formatNumber(report.costKpi.perKm, 3)} €/χλμ`
                  : '—'}
              </span>
            </div>
          </article>

          {/* 4. Έσοδο */}
          <article className="bg-card rounded-2xl border border-subtle p-3.5 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted">Έσοδο</span>
              <span className="w-8 h-8 rounded-xl bg-[#2E7D32]/15 text-[#2E7D32] dark:text-[#81c784] flex items-center justify-center shrink-0">
                <Euro className="w-4 h-4" />
              </span>
            </div>
            <div className="text-lg sm:text-xl font-bold text-emerald-700 dark:text-emerald-300 leading-tight">
              {formatCurrency(report.incomeKpi.total)}
            </div>
            <div className="pt-2 border-t border-subtle flex items-center justify-between text-[11px] text-secondary gap-1">
              <span>
                {report.incomeKpi.perDay !== null
                  ? `${formatCurrency(report.incomeKpi.perDay)}/ημ.`
                  : '—'}
              </span>
              <span>
                {report.incomeKpi.perKm !== null
                  ? `${formatNumber(report.incomeKpi.perKm, 3)} €/χλμ`
                  : '—'}
              </span>
            </div>
          </article>
        </section>

        {/* Fuel-specific Pro Highlight Strip on Refuel Tab */}
        {activeTab === 'refuel' && report.fuelHighlights.refuelCount > 0 && (
          <section className="bg-card rounded-2xl border border-subtle p-3.5 grid grid-cols-3 gap-3 text-center">
            <div>
              <div className="text-[11px] text-muted font-medium">Σύνολο λίτρων</div>
              <div className="text-sm sm:text-base font-bold text-primary mt-0.5">
                {formatLiters(report.fuelHighlights.totalLiters)}
              </div>
            </div>
            <div className="border-x border-subtle px-2">
              <div className="text-[11px] text-muted font-medium flex items-center justify-center gap-1">
                <Droplets className="w-3 h-3 text-[#006978] dark:text-[#4dd0e1]" />
                <span>Μέση κατανάλωση</span>
              </div>
              <div className="text-sm sm:text-base font-bold text-[#006978] dark:text-[#4dd0e1] mt-0.5">
                {formatConsumption(report.fuelHighlights.avgConsumptionL100)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-muted font-medium">Μέση τιμή/L</div>
              <div className="text-sm sm:text-base font-bold text-primary mt-0.5">
                {report.fuelHighlights.avgPricePerLiter !== null
                  ? formatPricePerLiter(report.fuelHighlights.avgPricePerLiter)
                  : '—'}
              </div>
            </div>
          </section>
        )}

        {/* Chart 1: Monthly Stacked Bar Chart */}
        <MonthlyStackedBarChart
          data={report.monthlySeries}
          mode={activeTab === 'trip' ? 'distance' : 'money'}
        />

        {/* Charts 2 & 3: Cost Donut Chart & Odometer Line/Area Chart */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <CostDonutChart
            title={report.donutTitle}
            slices={report.donutSlices}
            total={report.donutTotal}
            unit={report.donutUnit}
          />
          <OdometerAreaChart points={report.odometerSeries} />
        </div>
      </div>
    </div>
  );
}
