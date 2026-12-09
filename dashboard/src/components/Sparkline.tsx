import type { PassRateTrendPoint } from "@pr-proof/shared";
import { useId } from "react";

interface SparklineProps {
  points: readonly PassRateTrendPoint[];
  passRate: number;
  label: string;
}

export function Sparkline({ points, passRate, label }: SparklineProps) {
  const gradientId = useId();
  const width = 124;
  const height = 34;
  const padX = 4;
  const padY = 5;

  const strokeColor =
    passRate >= 85 ? "#10b981" : passRate >= 70 ? "#f59e0b" : "#f43f5e";

  const data =
    points.length === 1 && points[0]
      ? [points[0], points[0]]
      : points.length > 1
        ? points
        : [
            { date: "", total: 0, passed: 0, passRate: 0 },
            { date: "", total: 0, passed: 0, passRate: 0 },
          ];

  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = data.map((point, index) => {
    const x = padX + (index / Math.max(1, data.length - 1)) * innerW;
    const y = padY + innerH - (point.passRate / 100) * innerH;
    return { x, y, point };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");

  const first = coords[0];
  const last = coords[coords.length - 1];
  const areaPath =
    first && last
      ? `${linePath} L ${last.x.toFixed(1)} ${(height - padY).toFixed(1)} L ${first.x.toFixed(1)} ${(height - padY).toFixed(1)} Z`
      : "";

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      className="overflow-visible"
    >
      <title>{label}</title>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.24" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <line
        x1={padX}
        y1={height - padY}
        x2={width - padX}
        y2={height - padY}
        stroke="currentColor"
        strokeOpacity="0.12"
        strokeWidth="1"
      />
      {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}
      <path
        d={linePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {last && (
        <circle
          cx={last.x}
          cy={last.y}
          r="2.8"
          fill={strokeColor}
          className="stroke-white dark:stroke-zinc-900"
          strokeWidth="1.2"
        />
      )}
    </svg>
  );
}
