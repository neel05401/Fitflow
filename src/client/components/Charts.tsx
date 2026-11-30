import React, { useState } from 'react';

export interface BarDatum {
  label: string;
  value: number;
  secondaryValue?: number;
}

export const SimpleBarChart: React.FC<{
  data: BarDatum[];
  height?: number;
  accentColor?: string;
  secondaryColor?: string;
  valuePrefix?: string;
  primaryLabel?: string;
  secondaryLabel?: string;
  emptyText?: string;
}> = ({
  data,
  height = 200,
  accentColor = '#22C55E',
  secondaryColor = '#F59E0B',
  valuePrefix = '',
  primaryLabel = 'Primary',
  secondaryLabel = 'Secondary',
  emptyText = 'No recorded data for the selected filters.',
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxVal = Math.max(
    1,
    ...data.map((d) => Math.max(d.value, d.secondaryValue ?? 0))
  );

  if (data.length === 0 || data.every((d) => d.value === 0 && (d.secondaryValue ?? 0) === 0)) {
    return (
      <div
        className="flex items-center justify-center rounded-lg border border-dashed border-white/10 bg-[#0D1219] text-sm text-slate-400"
        style={{ height }}
      >
        {emptyText}
      </div>
    );
  }

  return (
    <div className="relative select-none">
      <div
        className="flex items-end gap-1.5 sm:gap-2 pt-6 pb-1"
        style={{ height }}
      >
        {data.map((item, idx) => {
          const pct = Math.max(2, Math.round((item.value / maxVal) * 100));
          const secPct =
            item.secondaryValue !== undefined
              ? Math.max(item.secondaryValue > 0 ? 2 : 0, Math.round((item.secondaryValue / maxVal) * 100))
              : 0;
          const isHovered = hoveredIdx === idx;
          return (
            <div
              key={`${item.label}-${idx}`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="group relative flex flex-1 flex-col items-center h-full justify-end min-w-0"
            >
              {isHovered && (
                <div className="pointer-events-none absolute -top-2 z-20 whitespace-nowrap rounded-md border border-white/15 bg-[#0A0D12] px-2 py-1 text-[11px] font-mono tabular-nums text-slate-100 shadow-lg">
                  <div className="font-sans font-medium text-slate-300">{item.label}</div>
                  <div>
                    {primaryLabel}: {valuePrefix}
                    {item.value.toLocaleString('en-IN')}
                  </div>
                  {item.secondaryValue !== undefined && (
                    <div className="text-amber-300">
                      {secondaryLabel}: {valuePrefix}
                      {item.secondaryValue.toLocaleString('en-IN')}
                    </div>
                  )}
                </div>
              )}
              <div className="flex w-full items-end justify-center gap-1 h-[calc(100%-24px)]">
                <div
                  className="w-full max-w-[26px] rounded-t-sm transition-opacity duration-150"
                  style={{
                    height: `${pct}%`,
                    backgroundColor: accentColor,
                    opacity: hoveredIdx === null || isHovered ? 0.92 : 0.45,
                  }}
                />
                {item.secondaryValue !== undefined && (
                  <div
                    className="w-full max-w-[26px] rounded-t-sm transition-opacity duration-150"
                    style={{
                      height: `${secPct}%`,
                      backgroundColor: secondaryColor,
                      opacity: hoveredIdx === null || isHovered ? 0.85 : 0.4,
                    }}
                  />
                )}
              </div>
              <span className="mt-1.5 w-full truncate text-center font-mono text-[10px] text-slate-400">
                {item.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export interface LinePoint {
  label: string;
  value: number;
}

export const SimpleLineChart: React.FC<{
  points: LinePoint[];
  height?: number;
  strokeColor?: string;
  unit?: string;
  emptyText?: string;
}> = ({
  points,
  height = 180,
  strokeColor = '#22C55E',
  unit = '',
  emptyText = 'Add at least one entry to plot your trend.',
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div
        className="flex items-center justify-center rounded-lg border border-dashed border-white/10 bg-[#0D1219] text-sm text-slate-400"
        style={{ height }}
      >
        {emptyText}
      </div>
    );
  }

  const width = 560;
  const padX = 28;
  const padY = 22;
  const vals = points.map((p) => p.value);
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  const span = Math.max(1, maxV - minV);

  const coords = points.map((p, i) => {
    const x =
      points.length === 1
        ? width / 2
        : padX + (i / (points.length - 1)) * (width - padX * 2);
    const y =
      points.length === 1
        ? height / 2
        : height - padY - ((p.value - minV) / span) * (height - padY * 2);
    return { x, y, ...p };
  });

  const polyline = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const areaPath =
    coords.length > 1
      ? `M ${coords[0].x},${height - padY} L ${coords.map((c) => `${c.x},${c.y}`).join(' L ')} L ${
          coords[coords.length - 1].x
        },${height - padY} Z`
      : '';

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        role="img"
        aria-label="Trend line chart"
      >
        <defs>
          <linearGradient id="fitflowLineArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
          </linearGradient>
        </defs>

        <line
          x1={padX}
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="1"
        />
        <line
          x1={padX}
          y1={padY}
          x2={width - padX}
          y2={padY}
          stroke="rgba(255,255,255,0.05)"
          strokeDasharray="4 4"
          strokeWidth="1"
        />

        {areaPath && <path d={areaPath} fill="url(#fitflowLineArea)" />}
        {coords.length > 1 && (
          <polyline
            fill="none"
            stroke={strokeColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyline}
          />
        )}

        {coords.map((c, idx) => (
          <g
            key={`${c.label}-${idx}`}
            onMouseEnter={() => setHoverIdx(idx)}
            onMouseLeave={() => setHoverIdx(null)}
            className="cursor-pointer"
          >
            <circle cx={c.x} cy={c.y} r={12} fill="transparent" />
            <circle
              cx={c.x}
              cy={c.y}
              r={hoverIdx === idx ? 5.5 : 3.5}
              fill="#0A0D12"
              stroke={strokeColor}
              strokeWidth="2.2"
            />
            <text
              x={c.x}
              y={height - 4}
              textAnchor="middle"
              fill="#94A3B8"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              {c.label.slice(5)}
            </text>
          </g>
        ))}
      </svg>

      {hoverIdx !== null && coords[hoverIdx] && (
        <div className="mt-1 flex items-center justify-between rounded-md border border-white/10 bg-[#0D1219] px-3 py-1.5 text-xs font-mono tabular-nums text-slate-200">
          <span>{coords[hoverIdx].label}</span>
          <span className="font-semibold text-emerald-400">
            {coords[hoverIdx].value}
            {unit}
          </span>
        </div>
      )}
    </div>
  );
};

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

export const SimpleDonutChart: React.FC<{
  slices: DonutSlice[];
  centerLabel: string;
  centerValue: string;
  valuePrefix?: string;
}> = ({ slices, centerLabel, centerValue, valuePrefix = '' }) => {
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;

  let offset = 0;
  const arcs = slices.map((slice) => {
    const pct = total > 0 ? slice.value / total : 0;
    const dash = pct * circumference;
    const arc = { ...slice, dash, offset, pct: Math.round(pct * 100) };
    offset += dash;
    return arc;
  });

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative h-36 w-36 shrink-0">
        <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="16"
          />
          {total > 0 &&
            arcs.map((arc) => (
              <circle
                key={arc.label}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={arc.color}
                strokeWidth="16"
                strokeDasharray={`${arc.dash} ${circumference}`}
                strokeDashoffset={-arc.offset}
              />
            ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[11px] text-slate-400">{centerLabel}</span>
          <span className="font-mono text-base font-semibold tabular-nums text-white">
            {centerValue}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2">
        {arcs.map((arc) => (
          <div key={arc.label} className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-xs"
                style={{ backgroundColor: arc.color }}
              />
              <span className="truncate text-slate-300 capitalize">
                {arc.label.replace(/_/g, ' ')}
              </span>
            </div>
            <div className="font-mono tabular-nums text-slate-200 whitespace-nowrap ml-3">
              {valuePrefix}
              {arc.value.toLocaleString('en-IN')}{' '}
              <span className="text-slate-500">({arc.pct}%)</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
