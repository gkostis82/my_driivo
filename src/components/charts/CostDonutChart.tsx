import { useState } from 'react';
import { PieChart } from 'lucide-react';
import type { DonutSlice } from '../../lib/reportsMath';
import { formatCurrency, formatKm, formatNumber } from '../../lib/format';

interface CostDonutChartProps {
  title: string;
  slices: DonutSlice[];
  total: number;
  unit: 'eur' | 'km';
}

export function CostDonutChart({ title, slices, total, unit }: CostDonutChartProps) {
  const [activeId, setActiveId] = useState<string | null>(null);

  const activeSlice = slices.find((s) => s.id === activeId) ?? null;

  const formatVal = (v: number) => (unit === 'km' ? formatKm(v) : formatCurrency(v));

  if (slices.length === 0 || total <= 0) {
    return (
      <section className="bg-card rounded-2xl border border-subtle p-4 space-y-3">
        <div className="flex items-center gap-2">
          <PieChart className="w-4 h-4 text-[#006978] dark:text-[#4dd0e1]" />
          <h3 className="text-sm font-bold text-primary">{title}</h3>
        </div>
        <div className="py-10 text-center text-xs text-muted">
          Δεν υπάρχουν καταχωρήσεις για κατανομή.
        </div>
      </section>
    );
  }

  const size = 180;
  const center = size / 2;
  const radius = 64;
  const strokeWidth = 24;
  const circumference = 2 * Math.PI * radius;

  let cumulativeFraction = 0;

  return (
    <section className="bg-card rounded-2xl border border-subtle p-4 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <PieChart className="w-4 h-4 text-[#006978] dark:text-[#4dd0e1]" />
          <h3 className="text-sm font-bold text-primary">{title}</h3>
        </div>
        {activeSlice && (
          <button
            type="button"
            onClick={() => setActiveId(null)}
            className="text-[11px] font-semibold text-[#006978] dark:text-[#4dd0e1] hover:underline"
          >
            Σύνολο
          </button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-4">
        {/* SVG Donut */}
        <div className="relative w-[176px] h-[176px] shrink-0">
          <svg
            role="img"
            aria-label={title}
            viewBox={`0 0 ${size} ${size}`}
            className="w-full h-full -rotate-90"
          >
            <circle
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke="var(--surface-elevated)"
              strokeWidth={strokeWidth}
            />

            {slices.map((slice) => {
              const fraction = slice.value / total;
              const dashLength = Math.max(0, fraction * circumference - (slices.length > 1 ? 2 : 0));
              const dashOffset = -cumulativeFraction * circumference;
              cumulativeFraction += fraction;
              const isSelected = activeId === slice.id;
              const dimmed = activeId !== null && !isSelected;

              return (
                <circle
                  key={slice.id}
                  cx={center}
                  cy={center}
                  r={radius}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth={isSelected ? strokeWidth + 4 : strokeWidth}
                  strokeDasharray={`${dashLength} ${circumference}`}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="butt"
                  opacity={dimmed ? 0.35 : 1}
                  className="cursor-pointer transition-all duration-200"
                  onClick={() => setActiveId(isSelected ? null : slice.id)}
                  onMouseEnter={() => setActiveId(slice.id)}
                  onMouseLeave={() => setActiveId(null)}
                />
              );
            })}
          </svg>

          {/* Center label */}
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-5 pointer-events-none">
            <span className="text-[10px] font-medium text-muted uppercase tracking-wide truncate max-w-full">
              {activeSlice ? activeSlice.label : 'Σύνολο'}
            </span>
            <span className="text-sm font-bold text-primary mt-0.5 leading-tight">
              {formatVal(activeSlice ? activeSlice.value : total)}
            </span>
            {activeSlice && (
              <span className="text-[11px] font-semibold text-secondary mt-0.5">
                {formatNumber(activeSlice.pct, 1)}%
              </span>
            )}
          </div>
        </div>

        {/* Breakdown List */}
        <div className="w-full flex-1 space-y-2">
          {slices.map((slice) => {
            const isSelected = activeId === slice.id;
            return (
              <button
                key={slice.id}
                type="button"
                onClick={() => setActiveId(isSelected ? null : slice.id)}
                onMouseEnter={() => setActiveId(slice.id)}
                onMouseLeave={() => setActiveId(null)}
                className={`w-full text-left p-2 rounded-xl border transition-colors ${
                  isSelected
                    ? 'border-strong bg-elevated'
                    : 'border-transparent hover:bg-elevated/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: slice.color }}
                    />
                    <span className="font-semibold text-primary truncate">{slice.label}</span>
                    <span className="text-[11px] text-muted shrink-0">({slice.count})</span>
                  </span>
                  <span className="shrink-0 font-bold text-primary">
                    {formatVal(slice.value)}{' '}
                    <span className="text-[11px] font-medium text-secondary">
                      ({formatNumber(slice.pct, 1)}%)
                    </span>
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-elevated overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(3, slice.pct)}%`,
                      backgroundColor: slice.color,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
