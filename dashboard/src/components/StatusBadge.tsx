import type { CheckStatus, VerificationStatus } from "@pr-proof/shared";
import { CheckCircle2, Clock, MinusCircle, XCircle } from "lucide-react";

interface StatusBadgeProps {
  status: VerificationStatus | CheckStatus;
  size?: "sm" | "md";
}

const STATUS_STYLES: Record<
  VerificationStatus | CheckStatus,
  { label: string; className: string; Icon: typeof CheckCircle2 }
> = {
  passed: {
    label: "Passed",
    className:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-300",
    Icon: CheckCircle2,
  },
  failed: {
    label: "Failed",
    className:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/50 dark:text-rose-300",
    Icon: XCircle,
  },
  timed_out: {
    label: "Timed out",
    className:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-300",
    Icon: Clock,
  },
  skipped: {
    label: "Skipped",
    className:
      "border-slate-200 bg-slate-100 text-slate-600 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-400",
    Icon: MinusCircle,
  },
};

export function StatusBadge({ status, size = "sm" }: StatusBadgeProps) {
  const { label, className, Icon } = STATUS_STYLES[status];
  const sizeClass =
    size === "md" ? "px-2.5 py-1 text-xs gap-1.5" : "px-2 py-0.5 text-[11px] gap-1";
  const iconClass = size === "md" ? "h-3.5 w-3.5" : "h-3 w-3";

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border font-medium ${sizeClass} ${className}`}
    >
      <Icon className={iconClass} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
