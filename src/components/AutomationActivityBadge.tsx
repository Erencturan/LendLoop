"use client";

import {
  AlertTriangle,
  Bell,
  Check,
  Clock,
  Hourglass,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import { formatRelativeTime } from "@/lib/constants";
import {
  buildLoanTimeline,
  type TimelineEventInput,
  type TimelineKind,
  type TimelineLoanInput,
} from "@/lib/dashboard-helpers";

export type AutomationEventItem = TimelineEventInput;

function StepIcon({ kind }: { kind: TimelineKind }) {
  const cls = "h-3 w-3";
  switch (kind) {
    case "requested":
      return <Send className={cls} />;
    case "approved":
    case "returned":
      return <Check className={cls} strokeWidth={2.5} />;
    case "declined":
    case "cancelled":
      return <X className={cls} strokeWidth={2.5} />;
    case "reminder":
      return <Clock className={cls} />;
    case "failed":
      return <AlertTriangle className={cls} />;
    case "waiting":
      return <Hourglass className={cls} />;
    case "due":
      return <RotateCcw className={cls} />;
    case "notification":
    default:
      return <Bell className={cls} />;
  }
}

function dotClass(kind: TimelineKind, state: string): string {
  if (state === "failed" || kind === "declined") return "border-[#b3261e] bg-[#fff5f4] text-[#b3261e]";
  if (state === "current") {
    return kind === "due"
      ? "border-[#222222] bg-white text-[#222222]"
      : "border-[#b45309] bg-[#fef7ec] text-[#b45309]";
  }
  if (kind === "reminder") return "border-[#f1d9b5] bg-[#fef7ec] text-[#b45309]";
  if (kind === "cancelled") return "border-line-strong bg-surface text-muted";
  return "border-[#222222] bg-[#222222] text-white";
}

/**
 * Lifecycle / automation timeline for a single loan:
 * Requested → Approved/Declined/Cancelled → notification & reminder events → Returned.
 */
export function AutomationActivityBadge({
  loan,
  events,
  todayIso,
}: {
  loan: TimelineLoanInput;
  events: AutomationEventItem[];
  todayIso?: string;
}) {
  const steps = buildLoanTimeline(loan, events ?? [], todayIso);

  return (
    <div className="mt-5 border-t border-line pt-4">
      <p className="text-xs font-semibold tracking-wide text-ink uppercase">
        Loan timeline
      </p>
      <ol className="mt-3 space-y-0" aria-label="Loan lifecycle timeline">
        {steps.map((step, index) => {
          const last = index === steps.length - 1;
          const overdueCurrent = step.state === "current" && step.kind === "due" && step.label.startsWith("Overdue");
          return (
            <li key={step.key} className="relative flex gap-3 pb-3 last:pb-0">
              {!last && (
                <span
                  aria-hidden="true"
                  className="absolute top-5 left-[9px] h-[calc(100%-1.25rem)] w-px bg-line-strong"
                />
              )}
              <span
                aria-hidden="true"
                className={`relative z-10 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border ${
                  overdueCurrent
                    ? "border-[#FF385C] bg-[#FF385C] text-white"
                    : dotClass(step.kind, step.state)
                }`}
              >
                <StepIcon kind={step.kind} />
              </span>
              <div className="min-w-0 flex-1 text-xs leading-[19px]">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span
                    className={`font-medium ${
                      step.state === "current" && !overdueCurrent ? "text-ink" : overdueCurrent ? "text-[#c13515]" : "text-ink"
                    } ${step.state === "upcoming" ? "text-muted" : ""}`}
                  >
                    {step.label}
                  </span>
                  {step.at !== undefined && (
                    <time
                      dateTime={new Date(step.at).toISOString()}
                      className="text-muted"
                      title={new Date(step.at).toLocaleString("en-US")}
                    >
                      {formatRelativeTime(step.at)}
                    </time>
                  )}
                </div>
                {step.detail && (
                  <p className="mt-0.5 leading-5 break-words text-muted">{step.detail}</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
