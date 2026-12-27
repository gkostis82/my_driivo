import { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import type { MonthlyReportPoint } from '../../lib/reportsMath';
import { ENTRY_VISUAL_META } from '../../lib/entryMeta';
import { formatCurrency, formatKm, formatNumber } from '../../lib/format';

interface MonthlyStackedBarChartProps {
  data: MonthlyReportPoint[];
  mode?: 'money' | 'distance';
}

type SeriesKey = 'fuel' | 'expense' | 'service' | 'income';

const SERIES_CONFIG: Array<{ key: SeriesKey; label: string; color: string }> = [
  { key: 'fuel', label: 'Ανεφοδιασμός', color: ENTRY_VISUAL_META.refuel.color },
  { key: 'expense', label: 'Δαπάνη', color: ENTRY_VISUAL_META.expense.color },
  { key: 'service', label: 'Επισκευή', color: ENTRY_VISUAL_META.service.color },
  { key: 'income', label: 'Έσοδο', color: ENTRY_VISUAL_META.income.color },
];

export function MonthlyStackedBarChart({
  data,
  mode = 'money',
}: MonthlyStackedBarChartProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [hiddenSeries, setHiddenSeries] = useState<Set<SeriesKey>>(new Set());

  const visibleData = useMemo(() => data.slice(-12), [data]);

  const activeIdx =
    selectedIndex !== null && selectedIndex < visibleData.length
      ? selectedIndex
      : visibleData.length > 0
        ? visibleData.length - 1
        : null;

  const activeMonth = activeIdx !== null ? visibleData[activeIdx] : null;

  const toggleSeries = (key: SeriesKey) => {
    setHiddenSeries((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const maxVal = useMemo(() => {
    if (visibleData.length === 0) return 100;
    let m = 0;
    for (const pt of visibleData) {
      if (mode === 'distance') {
        m = Math.max(m, pt.distanceKm);
      } else {
        const expStack =
          (hiddenSeries.has('fuel') ? 0 : pt.fuel) +
          (hiddenSeries.has('expense') ? 0 : pt.expense) +
          (hiddenSeries.has('service') ? 0 : pt.service);
        const inc = hiddenSeries.has('income') ? 0 : pt.income;
        m = Math.max(m, expStack, inc);
      }
    }
    if (m <= 0) return 100;
    // Nice rounded ceiling
    const pow = 10 ** Math.floor(Math.log10(m));
    return Math.ceil((m * 1.12) / (pow / 2)) * (pow / 2);
  }, [visibleData, hiddenSeries, mode]);

  if (visibleData.length === 0) {
    return (
      <section className="bg-card rounded-2xl border border-subtle p-4 space-y-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-[#006978] dark:text-[#4dd0e1]" />
          <h3 className="text-sm font-bold text-primary">
            {mode === 'distance' ? 'Μηνιαία απόσταση διαδρομών' : 'Μηνιαία έξοδα & έσοδα'}
          </h3>
        </div>
        <div className="py-10 text-center text-xs text-muted">
          Δεν υπάρχουν δεδομένα στο επιλεγμένο εύρος ημερομηνιών.
        </div>
      </section>
    );
  }

  const chartHeight = 195;
  const topPad = 14;
  const bottomPad = 28;
  const leftPad = 46;
  const rightPad = 12;
  const plotHeight = chartHeight - topPad - bottomPad;
  const slotWidth = Math.max(46, Math.min(76, 520 / Math.max(visibleData.length, 3)));
  const chartWidth = Math.max(320, leftPad + rightPad + visibleData.length * slotWidth);
  const yTicks = [0, 0.25, 0.5, 0.75, 1];

  const hasAnyIncome =
    mode === 'money' &&
    !hiddenSeries.has('income') &&
    visibleData.some((d) => d.income > 0);

  return (
    <section className="bg-card rounded-2xl border border-subtle p-4 space-y-3">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#006978] dark:text-[#4dd0e1]" />
            <h3 className="text-sm font-bold text-primary">
              {mode === 'distance' ? 'Μηνιαία απόσταση διαδρομών' : 'Μηνιαία έξοδα & έσοδα'}
            </h3>
          </div>
          <p className="text-[11px] text-muted mt-0.5">
            Πατήστε σε οποιονδήποτε μήνα για αναλυτικά στοιχεία
          </p>
        </div>

        {/* Interactive Legend */}
        {mode === 'money' && (
          <div className="flex items-center flex-wrap gap-1.5">
            {SERIES_CONFIG.map((s) => {
              const hidden = hiddenSeries.has(s.key);
              return (
                <button
                  key={s.key}
                  type="button"
                  aria-pressed={!hidden}
                  onClick={() => toggleSeries(s.key)}
                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-[11px] font-semibold border transition-opacity ${
                    hidden
                      ? 'opacity-40 border-subtle bg-elevated text-muted line-through'
                      : 'border-subtle bg-elevated text-secondary hover:text-primary'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: s.color }}
                  />
                  <span>{s.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Interactive Tooltip Banner for Active Month */}
      {activeMonth && (
        <div className="rounded-xl bg-elevated border border-subtle px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs">
          <div className="font-bold text-primary">
            {activeMonth.fullLabel}{' '}
            <span className="font-normal text-muted">({activeMonth.count} κατ.)</span>
          </div>
          {mode === 'distance' ? (
            <div className="font-bold text-[#1E88E5] dark:text-[#64b5f6]">
              {formatKm(activeMonth.distanceKm)}
            </div>
          ) : (
            <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-[11px]">
              {activeMonth.fuel > 0 && (
                <span className="font-semibold" style={{ color: ENTRY_VISUAL_META.refuel.color }}>
                  Καύσιμα: {formatCurrency(activeMonth.fuel)}
                </span>
              )}
              {activeMonth.expense > 0 && (
                <span className="font-semibold" style={{ color: ENTRY_VISUAL_META.expense.color }}>
                  Δαπάνες: {formatCurrency(activeMonth.expense)}
                </span>
              )}
              {activeMonth.service > 0 && (
                <span className="font-semibold" style={{ color: ENTRY_VISUAL_META.service.color }}>
                  Επισκευές: {formatCurrency(activeMonth.service)}
                </span>
              )}
              {activeMonth.income > 0 && (
                <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                  Έσοδα: +{formatCurrency(activeMonth.income)}
                </span>
              )}
              <span className="font-bold text-primary">
                Σύνολο εξ.: {formatCurrency(activeMonth.totalCost)}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Responsive Scrollable SVG */}
      <div className="overflow-x-auto no-scrollbar -mx-1 px-1">
        <svg
          role="img"
          aria-label={
            mode === 'distance'
              ? 'Γράφημα μηνιαίας απόστασης διαδρομών'
              : 'Στοίβα μηνιαίων εξόδων και εσόδων'
          }
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="w-full h-auto min-w-[300px]"
        >
          {/* Horizontal grid lines */}
          {yTicks.map((t) => {
            const val = maxVal * t;
            const y = topPad + plotHeight - t * plotHeight;
            return (
              <g key={t}>
                <line
                  x1={leftPad}
                  x2={chartWidth - rightPad}
                  y1={y}
                  y2={y}
                  stroke="var(--border-subtle)"
                  strokeDasharray={t === 0 ? undefined : '3 3'}
                  strokeWidth={1}
                />
                <text
                  x={leftPad - 6}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize="10"
                  fill="var(--text-muted)"
                >
                  {mode === 'distance'
                    ? `${formatNumber(val, 0)}`
                    : `${formatNumber(val, 0)}€`}
                </text>
              </g>
            );
          })}

          {/* Monthly bar groups */}
          {visibleData.map((pt, idx) => {
            const slotX = leftPad + idx * slotWidth;
            const isSelected = idx === activeIdx;

            if (mode === 'distance') {
              const barW = Math.min(28, slotWidth * 0.5);
              const barH = (pt.distanceKm / maxVal) * plotHeight;
              const barX = slotX + (slotWidth - barW) / 2;
              const barY = topPad + plotHeight - barH;
              return (
                <g
                  key={pt.monthKey}
                  className="cursor-pointer"
                  onClick={() => setSelectedIndex(idx)}
                  onMouseEnter={() => setSelectedIndex(idx)}
                >
                  <rect
                    x={slotX + 2}
                    y={topPad}
                    width={slotWidth - 4}
                    height={plotHeight}
                    rx={8}
                    fill={isSelected ? 'var(--brand-petrol-soft)' : 'transparent'}
                    opacity={isSelected ? 0.55 : 0}
                  />
                  {barH > 0 && (
                    <rect
                      x={barX}
                      y={barY}
                      width={barW}
                      height={Math.max(2, barH)}
                      rx={4}
                      fill={ENTRY_VISUAL_META.trip.color}
                      opacity={isSelected ? 1 : 0.85}
                    />
                  )}
                  <text
                    x={slotX + slotWidth / 2}
                    y={chartHeight - 8}
                    textAnchor="middle"
                    fontSize="10.5"
                    fontWeight={isSelected ? 700 : 500}
                    fill={isSelected ? 'var(--text-primary)' : 'var(--text-muted)'}
                  >
                    {pt.shortLabel}
                  </text>
                </g>
              );
            }

            const fuelVal = hiddenSeries.has('fuel') ? 0 : pt.fuel;
            const expVal = hiddenSeries.has('expense') ? 0 : pt.expense;
            const srvVal = hiddenSeries.has('service') ? 0 : pt.service;
            const incVal = hiddenSeries.has('income') ? 0 : pt.income;

            const barW = hasAnyIncome
              ? Math.min(18, slotWidth * 0.34)
              : Math.min(26, slotWidth * 0.48);
            const gap = hasAnyIncome ? 3 : 0;
            const groupW = hasAnyIncome ? barW * 2 + gap : barW;
            const expX = slotX + (slotWidth - groupW) / 2;
            const incX = expX + barW + gap;

            const fuelH = (fuelVal / maxVal) * plotHeight;
            const expH = (expVal / maxVal) * plotHeight;
            const srvH = (srvVal / maxVal) * plotHeight;
            const incH = (incVal / maxVal) * plotHeight;

            const baseY = topPad + plotHeight;
            const fuelY = baseY - fuelH;
            const expY = fuelY - expH;
            const srvY = expY - srvH;
            const incY = baseY - incH;

            return (
              <g
                key={pt.monthKey}
                className="cursor-pointer"
                onClick={() => setSelectedIndex(idx)}
                onMouseEnter={() => setSelectedIndex(idx)}
              >
                <rect
                  x={slotX + 2}
                  y={topPad}
                  width={slotWidth - 4}
                  height={plotHeight}
                  rx={8}
                  fill={isSelected ? 'var(--brand-petrol-soft)' : 'transparent'}
                  opacity={isSelected ? 0.55 : 0}
                />

                {/* Stacked Cost Segments */}
                {fuelH > 0 && (
                  <rect
                    x={expX}
                    y={fuelY}
                    width={barW}
                    height={Math.max(1.5, fuelH)}
                    rx={expH === 0 && srvH === 0 ? 4 : 1.5}
                    fill={ENTRY_VISUAL_META.refuel.color}
                    opacity={isSelected ? 1 : 0.88}
                  />
                )}
                {expH > 0 && (
                  <rect
                    x={expX}
                    y={expY}
                    width={barW}
                    height={Math.max(1.5, expH)}
                    rx={srvH === 0 ? 4 : 1.5}
                    fill={ENTRY_VISUAL_META.expense.color}
                    opacity={isSelected ? 1 : 0.88}
                  />
                )}
                {srvH > 0 && (
                  <rect
                    x={expX}
                    y={srvY}
                    width={barW}
                    height={Math.max(1.5, srvH)}
                    rx={4}
                    fill={ENTRY_VISUAL_META.service.color}
                    opacity={isSelected ? 1 : 0.88}
                  />
                )}

                {/* Paired Income Bar */}
                {hasAnyIncome && incH > 0 && (
                  <rect
                    x={incX}
                    y={incY}
                    width={barW}
                    height={Math.max(2, incH)}
                    rx={4}
                    fill={ENTRY_VISUAL_META.income.color}
                    opacity={isSelected ? 1 : 0.88}
                  />
                )}

                <text
                  x={slotX + slotWidth / 2}
                  y={chartHeight - 8}
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight={isSelected ? 700 : 500}
                  fill={isSelected ? 'var(--text-primary)' : 'var(--text-muted)'}
                >
                  {pt.shortLabel}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}
