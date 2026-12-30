"use client";

import { Bell, Clock, AlertTriangle } from "lucide-react";
import { formatRelativeTime } from "@/lib/constants";
import type { AutomationEventType } from "@convex/lib/types";

export interface AutomationEventItem {
  _id: string;
  eventType: AutomationEventType;
  status: "sent" | "failed";
  summary: string;
  channel?: string;
  createdAt: number;
}

export function AutomationActivityBadge({
  events,
}: {
  events: AutomationEventItem[];
}) {
  if (!events || events.length === 0) {
    return null;
  }

  return (
    <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
        Automation Activity
      </p>
      <ul className="mt-1.5 space-y-1">
        {events.map((ev) => {
          const isFailed = ev.status === "failed" || ev.eventType === "automation_failed";
          const isReminder = ev.eventType === "overdue_reminder_sent";
          const labelPrefix = isFailed
            ? "Automation failed"
            : isReminder
              ? "Reminder sent"
              : "Notification sent";

          return (
            <li
              key={ev._id}
              className="flex items-center gap-2 text-xs text-slate-600"
            >
              {isFailed ? (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
              ) : isReminder ? (
                <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              ) : (
                <Bell className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              )}
              <span className="font-medium text-slate-700">
                {labelPrefix} {formatRelativeTime(ev.createdAt)}
              </span>
              <span className="text-slate-400">·</span>
              <span className="truncate text-slate-500">{ev.summary}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
