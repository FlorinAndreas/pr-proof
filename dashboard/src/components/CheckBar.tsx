import type { CheckResult } from "@pr-proof/shared";

interface CheckBarProps {
  checks: readonly CheckResult[];
}

const SEGMENT_COLORS: Record<CheckResult["status"], string> = {
  passed: "bg-emerald-500 dark:bg-emerald-400",
  failed: "bg-rose-500 dark:bg-rose-400",
  timed_out: "bg-amber-500 dark:bg-amber-400",
  skipped: "bg-slate-300 dark:bg-zinc-600",
};

export function CheckBar({ checks }: CheckBarProps) {
  return (
    <div
      className="flex h-1.5 w-24 overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-800"
      aria-hidden="true"
    >
      {checks.map((check, index) => (
        <span
          key={`${check.name}-${index}`}
          style={{ width: `${100 / Math.max(1, checks.length)}%` }}
          className={`${SEGMENT_COLORS[check.status]} ${index > 0 ? "border-l border-white/60 dark:border-zinc-900/60" : ""}`}
          title={`${check.name}: ${check.status}`}
        />
      ))}
    </div>
  );
}
