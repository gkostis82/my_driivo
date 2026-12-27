import { useId, useMemo, useState } from 'react';
import { TrendingUp } from 'lucide-react';
import type { OdometerPoint } from '../../lib/reportsMath';
import { formatKm, formatNumber } from '../../lib/format';

interface OdometerAreaChartProps {
  points: OdometerPoint[];
}

export function OdometerAreaChart({ points }: OdometerAreaChartProps) {
  const gradId = useId();
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  // Downsample gently only if > 60 points for clean SVG rendering while keeping first & last
  const visiblePoints = useMemo(() => {
    if (points.length <= 60) return points;
    const step = (points.length - 1) / 59;
    const sampled: OdometerPoint[] = [];
    for (let i = 0; i < 60; i++) {
      sampled.push(points[Math.round(i * step)]);
    }
    return sampled;
  }, [points]);

  const activeIdx =
    selectedIndex !== null && selectedIndex < visiblePoints.length
      ? selectedIndex
      : visiblePoints.length > 0
        ? visiblePoints.length - 1
        : null;

  const activePoint = activeIdx !== null ? visiblePoints[activeIdx] : null;

  if (visiblePoints.length < 2) {
    return (
      <section className="bg-card rounded-2xl border border-subtle p-4 space-y-3">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-[#006978] dark:text-[#4dd0e1]" />
          <h3 className="text-sm font-bold text-primary">Εξέλιξη χιλιομετρητή</h3>
        </div>
        <div className="py-10 text-center text-xs text-muted">
          Χρειάζονται τουλάχιστον 2 καταχωρήσεις με χιλιομετρητή για εμφάνιση καμπύλης.
        </div>
      </section>
    );
  }

  const width = 460;
  const height = 195;
  const topPad = 14;
  const bottomPad = 26;
  const leftPad = 56;
  const rightPad = 14;
  const plotW = width - leftPad - rightPad;
  const plotH = height - topPad - bottomPad;

  const minOdo = Math.min(...visiblePoints.map((p) => p.odometerKm));
  const maxOdo = Math.max(...visiblePoints.map((p) => p.odometerKm));
  const span = Math.max(100, maxOdo - minOdo);
  const yMin = Math.max(0, Math.floor((minOdo - span * 0.08) / 100) * 100);
  const yMax = Math.ceil((maxOdo + span * 0.08) / 100) * 100;
  const yRange = Math.max(1, yMax - yMin);

  const coords = visiblePoints.map((pt, i) => {
    const x =
      visiblePoints.length === 1
        ? leftPad + plotW / 2
        : leftPad + (i / (visiblePoints.length - 1)) * plotW;
    const y = topPad + plotH - ((pt.odometerKm - yMin) / yRange) * plotH;
    return { x, y, pt };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(topPad + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(topPad + plotH).toFixed(1)} Z`;

  const yTicks = [0, 0.33, 0.66, 1];
  const xLabelIndices = Array.from(
    new Set([0, Math.floor((coords.length - 1) / 2), coords.length - 1])
  );

  return (
    <section className="bg-card rounded-2xl border border-subtle p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#006978] dark:text-[#4dd0e1]" />
            <h3 className="text-sm font-bold text-primary">Εξέλιξη χιλιομετρητή</h3>
          </div>
          <p className="text-[11px] text-muted mt-0.5">
            +{formatKm(Math.max(0, maxOdo - minOdo))} στο επιλεγμένο διάστημα
          </p>
        </div>
      </div>

      {/* Selected Point Tooltip */}
      {activePoint && (
        <div className="rounded-xl bg-elevated border border-subtle px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs">
          <div className="flex items-center gap-2">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: activePoint.color }}
            />
            <span className="font-bold text-primary">{activePoint.dateLabel}</span>
            <span className="text-[11px] text-muted">• {activePoint.sourceLabel}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-bold text-[#006978] dark:text-[#4dd0e1]">
              {formatKm(activePoint.odometerKm)}
            </span>
            {activePoint.deltaKm !== null && activePoint.deltaKm > 0 && (
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                (+{formatNumber(activePoint.deltaKm, 0)})
              </span>
            )}
          </div>
        </div>
      )}

      <svg
        role="img"
        aria-label="Γράφημα εξέλιξης χιλιομετρητή"
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00897B" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#00897B" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Horizontal grid lines */}
        {yTicks.map((t) => {
          const val = yMin + t * yRange;
          const y = topPad + plotH - t * plotH;
          return (
            <g key={t}>
              <line
                x1={leftPad}
                x2={width - rightPad}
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
                fontSize="9.5"
                fill="var(--text-muted)"
              >
                {formatNumber(val, 0)}
              </text>
            </g>
          );
        })}

        {/* Area & Line */}
        <path d={areaPath} fill={`url(#${gradId})`} />
        <path
          d={linePath}
          fill="none"
          stroke="#00897B"
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* Active vertical guide line */}
        {activeIdx !== null && coords[activeIdx] && (
          <line
            x1={coords[activeIdx].x}
            x2={coords[activeIdx].x}
            y1={topPad}
            y2={topPad + plotH}
            stroke="var(--border-strong)"
            strokeDasharray="3 3"
            strokeWidth={1}
          />
        )}

        {/* Interactive Points */}
        {coords.map((c, idx) => {
          const isSelected = idx === activeIdx;
          return (
            <g
              key={c.pt.id}
              className="cursor-pointer"
              onClick={() => setSelectedIndex(idx)}
              onMouseEnter={() => setSelectedIndex(idx)}
            >
              {/* Generous invisible hit area for touch */}
              <circle cx={c.x} cy={c.y} r={14} fill="transparent" />
              <circle
                cx={c.x}
                cy={c.y}
                r={isSelected ? 5.5 : 3.2}
                fill={isSelected ? c.pt.color : 'var(--surface-card)'}
                stroke={isSelected ? 'var(--surface-card)' : '#00897B'}
                strokeWidth={2}
              />
            </g>
          );
        })}

        {/* X Axis Labels */}
        {xLabelIndices.map((idx) => {
          const c = coords[idx];
          if (!c) return null;
          const anchor =
            idx === 0 ? 'start' : idx === coords.length - 1 ? 'end' : 'middle';
          return (
            <text
              key={idx}
              x={c.x}
              y={height - 6}
              textAnchor={anchor}
              fontSize="10"
              fill="var(--text-muted)"
            >
              {c.pt.dateLabel}
            </text>
          );
        })}
      </svg>
    </section>
  );
}
