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
    <div className="mt-5 border-t border-line pt-4">
      <p className="text-xs font-semibold text-ink">
        Automation Activity
      </p>
      <ul className="mt-2 space-y-1.5">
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
              className="flex flex-wrap items-center gap-2 text-xs text-muted"
            >
              {isFailed ? (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#b3261e]" />
              ) : isReminder ? (
                <Clock className="h-3.5 w-3.5 shrink-0 text-[#b45309]" />
              ) : (
                <Bell className="h-3.5 w-3.5 shrink-0 text-[#717171]" />
              )}
              <span className="font-medium text-ink">
                {labelPrefix} {formatRelativeTime(ev.createdAt)}
              </span>
              <span className="text-[#b0b0b0]">·</span>
              <span className="min-w-0 break-words text-muted">{ev.summary}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
