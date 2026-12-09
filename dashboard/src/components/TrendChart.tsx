import type { PassRateTrendPoint } from "@pr-proof/shared";
import { useId, useState } from "react";
import { formatShortDate } from "../utils/format";

interface TrendChartProps {
  points: readonly PassRateTrendPoint[];
  repoName: string;
}

export function TrendChart({ points, repoName }: TrendChartProps) {
  const gradientId = useId();
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-slate-200 text-sm text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
        No trend data available yet.
      </div>
    );
  }

  const width = 680;
  const height = 190;
  const padLeft = 38;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 30;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const maxRuns = Math.max(1, ...points.map((p) => p.total));
  const stepX = points.length > 1 ? innerW / (points.length - 1) : 0;

  const coords = points.map((point, index) => {
    const x = points.length === 1 ? padLeft + innerW / 2 : padLeft + index * stepX;
    const y = padTop + innerH - (point.passRate / 100) * innerH;
    const barHeight = Math.max(6, (point.total / maxRuns) * (innerH * 0.45));
    return { x, y, barHeight, point };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");

  const first = coords[0];
  const last = coords[coords.length - 1];
  const areaPath =
    first && last && coords.length > 1
      ? `${linePath} L ${last.x.toFixed(1)} ${(padTop + innerH).toFixed(1)} L ${first.x.toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`
      : "";

  const active =
    hoveredIndex !== null ? coords[hoveredIndex] : coords[coords.length - 1];

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-zinc-800 dark:bg-zinc-900/70">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
            Pass-rate trend
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Daily verification pass rate (%) and PR run volume
          </p>
        </div>

        {active && (
          <div
            className="flex items-center gap-3 rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-xs dark:border-zinc-800 dark:bg-zinc-950/60"
            aria-live="polite"
          >
            <span className="font-medium text-slate-700 dark:text-zinc-300">
              {formatShortDate(active.point.date)}
            </span>
            <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
              {active.point.passRate}%
            </span>
            <span className="text-slate-500 dark:text-zinc-400">
              {active.point.passed}/{active.point.total} passed
            </span>
          </div>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Pass-rate trend chart for ${repoName} across ${points.length} active days`}
          className="h-44 w-full min-w-[320px]"
          onMouseLeave={() => setHoveredIndex(null)}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {[0, 50, 100].map((tick) => {
            const y = padTop + innerH - (tick / 100) * innerH;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity="0.1"
                  strokeDasharray={tick === 0 ? undefined : "3 3"}
                />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px] dark:fill-zinc-500"
                >
                  {tick}%
                </text>
              </g>
            );
          })}

          {coords.map((c, idx) => (
            <rect
              key={`bar-${c.point.date}`}
              x={c.x - 8}
              y={padTop + innerH - c.barHeight}
              width={16}
              height={c.barHeight}
              rx={3}
              className={
                hoveredIndex === idx
                  ? "fill-emerald-500/25 dark:fill-emerald-400/25"
                  : "fill-slate-200/80 dark:fill-zinc-800"
              }
            />
          ))}

          {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}

          {coords.length > 1 && (
            <path
              d={linePath}
              fill="none"
              stroke="#10b981"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {coords.map((c, idx) => {
            const isActive = hoveredIndex === idx;
            const showLabel =
              points.length <= 7 ||
              idx === 0 ||
              idx === points.length - 1 ||
              idx % Math.ceil(points.length / 6) === 0;

            return (
              <g
                key={c.point.date}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIndex(idx)}
              >
                <circle cx={c.x} cy={c.y} r="14" fill="transparent" />
                <circle
                  cx={c.x}
                  cy={c.y}
                  r={isActive ? 5 : 3.5}
                  fill={c.point.passRate >= 85 ? "#10b981" : c.point.passRate >= 50 ? "#f59e0b" : "#f43f5e"}
                  className="stroke-white transition-all dark:stroke-zinc-900"
                  strokeWidth="2"
                />
                {showLabel && (
                  <text
                    x={c.x}
                    y={height - 8}
                    textAnchor="middle"
                    className="fill-slate-500 text-[10px] dark:fill-zinc-400"
                  >
                    {formatShortDate(c.point.date)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
