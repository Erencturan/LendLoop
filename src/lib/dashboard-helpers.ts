import type {
  LoanStatus,
  ToolAvailability,
  ToolCategory,
  ToolCondition,
} from "@convex/lib/types";
import { CATEGORY_LABELS, CONDITION_LABELS } from "./constants";

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

const DAY_MS = 86_400_000;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Today's date as YYYY-MM-DD in UTC (matches the Convex backend's "today"). */
export function todayIsoUtc(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function isoToUtcMs(value: string): number | null {
  if (!ISO_DATE_RE.test(value)) return null;
  const ms = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isNaN(ms) ? null : ms;
}

/** Whole days from `from` to `to` (positive when `to` is later). */
export function daysBetweenIso(from: string, to: string): number {
  const a = isoToUtcMs(from);
  const b = isoToUtcMs(to);
  if (a === null || b === null) return 0;
  return Math.round((b - a) / DAY_MS);
}

/** Inclusive number of days in a borrow range (same-day borrow = 1 day). */
export function borrowDurationDays(start: string, end: string): number {
  return Math.max(1, daysBetweenIso(start, end) + 1);
}

export function formatDayCount(days: number): string {
  return `${days} ${days === 1 ? "day" : "days"}`;
}

function formatShortDay(value: string, withYear: boolean): string {
  const ms = isoToUtcMs(value);
  if (ms === null) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  }).format(new Date(ms));
}

/**
 * Human-readable borrow range with duration, e.g. "Dec 30 – Jan 2 · 4 days".
 * Years are shown when the range crosses a year boundary or falls outside
 * the current year.
 */
export function formatBorrowRange(
  start: string,
  end: string,
  todayIso: string = todayIsoUtc()
): string {
  const startYear = start.slice(0, 4);
  const endYear = end.slice(0, 4);
  const currentYear = todayIso.slice(0, 4);
  const withYear =
    startYear !== endYear || startYear !== currentYear || endYear !== currentYear;
  const range =
    start === end
      ? formatShortDay(start, withYear)
      : `${formatShortDay(start, withYear)} – ${formatShortDay(end, withYear)}`;
  return `${range} · ${formatDayCount(borrowDurationDays(start, end))}`;
}

/* ------------------------------------------------------------------ */
/* Loan status context                                                 */
/* ------------------------------------------------------------------ */

export interface LoanLike {
  status: LoanStatus;
  startDate: string;
  endDate: string;
}

export type LoanPhase =
  | "pending"
  | "upcoming"
  | "active"
  | "due_today"
  | "overdue"
  | "returned"
  | "declined"
  | "cancelled";

export interface LoanStatusContext {
  phase: LoanPhase;
  /** Short pill label, e.g. "Overdue", "Approved". */
  label: string;
  /** Relative context, e.g. "Starts in 2 days", "Active · Due in 3 days". */
  detail: string;
  tone: "pending" | "positive" | "neutral" | "danger";
}

export function isOverdue(loan: LoanLike, todayIso: string): boolean {
  return loan.status === "approved" && loan.endDate < todayIso;
}

function inDays(days: number): string {
  if (days === 1) return "tomorrow";
  return `in ${formatDayCount(days)}`;
}

/** Status pill + relative countdown/due context for a loan. */
export function getLoanStatusContext(
  loan: LoanLike,
  todayIso: string = todayIsoUtc()
): LoanStatusContext {
  const untilStart = daysBetweenIso(todayIso, loan.startDate);
  const untilEnd = daysBetweenIso(todayIso, loan.endDate);

  switch (loan.status) {
    case "pending": {
      let detail = "Awaiting lender approval";
      if (untilStart > 0) detail = `Awaiting approval · Starts ${inDays(untilStart)}`;
      else if (untilStart === 0) detail = "Awaiting approval · Starts today";
      else if (untilEnd >= 0) detail = "Awaiting approval · Requested dates in progress";
      else detail = "Awaiting approval · Requested dates have passed";
      return { phase: "pending", label: "Pending", detail, tone: "pending" };
    }
    case "approved": {
      if (untilStart > 0) {
        return {
          phase: "upcoming",
          label: "Approved",
          detail: `Starts ${inDays(untilStart)}`,
          tone: "positive",
        };
      }
      if (untilEnd > 0) {
        return {
          phase: "active",
          label: "Approved",
          detail: `Active · Due ${inDays(untilEnd)}`,
          tone: "positive",
        };
      }
      if (untilEnd === 0) {
        return { phase: "due_today", label: "Due today", detail: "Active · Due today", tone: "pending" };
      }
      const overdue = -untilEnd;
      return {
        phase: "overdue",
        label: "Overdue",
        detail: `Overdue by ${formatDayCount(overdue)}`,
        tone: "danger",
      };
    }
    case "returned":
      return { phase: "returned", label: "Returned", detail: "Returned", tone: "neutral" };
    case "declined":
      return { phase: "declined", label: "Declined", detail: "Declined by lender", tone: "neutral" };
    case "cancelled":
    default:
      return { phase: "cancelled", label: "Cancelled", detail: "Cancelled", tone: "neutral" };
  }
}

/* ------------------------------------------------------------------ */
/* Splitting active work vs. history                                   */
/* ------------------------------------------------------------------ */

export function isActiveLoan(loan: { status: LoanStatus }): boolean {
  return loan.status === "pending" || loan.status === "approved";
}

export function isHistoryLoan(loan: { status: LoanStatus }): boolean {
  return !isActiveLoan(loan);
}

export interface LoanGroups<T> {
  active: T[];
  history: T[];
}

/**
 * Splits loans into Active & Pending vs. Borrow History (returned / declined /
 * cancelled). Active: pending first (needs attention), then approved, each by
 * start date ascending. History: most recently updated first.
 */
export function splitLoans<
  T extends { status: LoanStatus; startDate: string; updatedAt: number; createdAt: number },
>(loans: readonly T[]): LoanGroups<T> {
  const active = loans
    .filter(isActiveLoan)
    .slice()
    .sort((a, b) => {
      const rank = (l: T) => (l.status === "pending" ? 0 : 1);
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      return a.startDate.localeCompare(b.startDate);
    });
  const history = loans
    .filter(isHistoryLoan)
    .slice()
    .sort((a, b) => (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt));
  return { active, history };
}

/* ------------------------------------------------------------------ */
/* Tab badge counters                                                  */
/* ------------------------------------------------------------------ */

export interface TabBadge {
  count: number;
  /** "attention" renders in brand #FF385C (something needs the user's action). */
  tone: "attention" | "neutral";
  /** Accessible description of what the number means. */
  description: string;
}

export interface TabBadges {
  myRequests: TabBadge | null;
  incoming: TabBadge | null;
}

export function computeTabBadges(
  myRequests: readonly { status: LoanStatus }[] | undefined,
  incoming: readonly { status: LoanStatus }[] | undefined
): TabBadges {
  let myRequestsBadge: TabBadge | null = null;
  if (myRequests) {
    const active = myRequests.filter(isActiveLoan).length;
    if (active > 0) {
      myRequestsBadge = {
        count: active,
        tone: "neutral",
        description: `${active} active or pending ${active === 1 ? "request" : "requests"}`,
      };
    }
  }

  let incomingBadge: TabBadge | null = null;
  if (incoming) {
    const pending = incoming.filter((l) => l.status === "pending").length;
    const approved = incoming.filter((l) => l.status === "approved").length;
    if (pending > 0) {
      incomingBadge = {
        count: pending,
        tone: "attention",
        description: `${pending} pending ${pending === 1 ? "request" : "requests"} awaiting your decision`,
      };
    } else if (approved > 0) {
      incomingBadge = {
        count: approved,
        tone: "neutral",
        description: `${approved} active ${approved === 1 ? "loan" : "loans"}`,
      };
    }
  }

  return { myRequests: myRequestsBadge, incoming: incomingBadge };
}

/* ------------------------------------------------------------------ */
/* Tool search + filters                                               */
/* ------------------------------------------------------------------ */

export type AvailabilityFilter = "all" | ToolAvailability;

export interface FilterableTool {
  name: string;
  description: string;
  category: ToolCategory;
  condition: ToolCondition;
  availability: ToolAvailability;
  ownerName?: string;
}

export interface ToolFilters {
  keyword: string;
  category: ToolCategory | "all";
  availability: AvailabilityFilter;
}

export const DEFAULT_TOOL_FILTERS: ToolFilters = {
  keyword: "",
  category: "all",
  availability: "all",
};

/** Lowercase, strip diacritics, collapse whitespace. */
export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function toolHaystack(tool: FilterableTool): string {
  return normalizeText(
    [
      tool.name,
      tool.description,
      CATEGORY_LABELS[tool.category] ?? tool.category,
      tool.category,
      CONDITION_LABELS[tool.condition] ?? tool.condition,
      tool.condition.replace(/_/g, " "),
      tool.ownerName ?? "",
    ].join(" ")
  );
}

/** Every whitespace-separated keyword token must appear somewhere in the tool. */
export function toolMatchesKeyword(tool: FilterableTool, keyword: string): boolean {
  const tokens = normalizeText(keyword).split(" ").filter(Boolean);
  if (tokens.length === 0) return true;
  const haystack = toolHaystack(tool);
  return tokens.every((t) => haystack.includes(t));
}

export function filterTools<T extends FilterableTool>(
  tools: readonly T[],
  filters: ToolFilters
): T[] {
  return tools.filter((tool) => {
    if (filters.category !== "all" && tool.category !== filters.category) return false;
    if (filters.availability !== "all" && tool.availability !== filters.availability) return false;
    return toolMatchesKeyword(tool, filters.keyword);
  });
}

export function hasActiveToolFilters(filters: ToolFilters): boolean {
  return (
    filters.keyword.trim() !== "" ||
    filters.category !== "all" ||
    filters.availability !== "all"
  );
}

export interface AvailabilityCounts {
  all: number;
  available: number;
  borrowed: number;
}

/** Availability counts within the current keyword + category selection. */
export function countByAvailability<T extends FilterableTool>(
  tools: readonly T[],
  filters: Pick<ToolFilters, "keyword" | "category">
): AvailabilityCounts {
  const scoped = filterTools(tools, { ...filters, availability: "all" });
  return {
    all: scoped.length,
    available: scoped.filter((t) => t.availability === "available").length,
    borrowed: scoped.filter((t) => t.availability === "borrowed").length,
  };
}

export function formatResultSummary(shown: number, total: number): string {
  return `Showing ${shown} of ${total} ${total === 1 ? "tool" : "tools"}`;
}

/* ------------------------------------------------------------------ */
/* Borrow context for tool cards                                       */
/* ------------------------------------------------------------------ */

export interface ToolLoanLike extends LoanLike {
  toolId: string;
  borrowerName?: string;
  updatedAt?: number;
}

export interface ToolBorrowContext {
  loan: ToolLoanLike;
  context: LoanStatusContext;
}

/**
 * Picks the approved loan that best describes a borrowed tool: an overdue or
 * in-progress loan first, otherwise the next upcoming approved loan.
 */
export function findToolBorrowContext<T extends ToolLoanLike>(
  toolId: string,
  loans: readonly T[] | undefined,
  todayIso: string = todayIsoUtc()
): { loan: T; context: LoanStatusContext } | null {
  if (!loans) return null;
  const approved = loans.filter((l) => l.toolId === toolId && l.status === "approved");
  if (approved.length === 0) return null;
  const current = approved
    .filter((l) => l.startDate <= todayIso)
    .sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
  const upcoming = approved
    .filter((l) => l.startDate > todayIso)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  const loan = current ?? upcoming;
  if (!loan) return null;
  return { loan, context: getLoanStatusContext(loan, todayIso) };
}

export function countPendingForTool(
  toolId: string,
  loans: readonly { toolId: string; status: LoanStatus }[] | undefined
): number {
  if (!loans) return 0;
  return loans.filter((l) => l.toolId === toolId && l.status === "pending").length;
}

/* ------------------------------------------------------------------ */
/* Lifecycle / automation timeline                                     */
/* ------------------------------------------------------------------ */

export interface TimelineEventInput {
  _id: string;
  eventType: "request_notification_sent" | "overdue_reminder_sent" | "automation_failed";
  status: "sent" | "failed";
  summary: string;
  createdAt: number;
}

export interface TimelineLoanInput extends LoanLike {
  createdAt: number;
  updatedAt: number;
  returnedAt?: number;
}

export type TimelineKind =
  | "requested"
  | "approved"
  | "declined"
  | "cancelled"
  | "notification"
  | "reminder"
  | "failed"
  | "returned"
  | "waiting"
  | "due";

export interface TimelineStep {
  key: string;
  kind: TimelineKind;
  label: string;
  detail?: string;
  at?: number;
  state: "done" | "current" | "upcoming" | "failed";
}

/**
 * Builds a scannable lifecycle timeline:
 * Requested → Approved/Declined/Cancelled → automation events → Returned,
 * plus a "current" marker for pending / active / overdue loans.
 */
export function buildLoanTimeline(
  loan: TimelineLoanInput,
  events: readonly TimelineEventInput[] = [],
  todayIso: string = todayIsoUtc()
): TimelineStep[] {
  const steps: TimelineStep[] = [
    { key: "requested", kind: "requested", label: "Requested", at: loan.createdAt, state: "done" },
  ];

  const decisionAt =
    loan.status === "returned" ? Math.min(loan.updatedAt, loan.returnedAt ?? loan.updatedAt) : loan.updatedAt;

  if (loan.status === "approved" || loan.status === "returned") {
    steps.push({ key: "approved", kind: "approved", label: "Approved by lender", at: loan.status === "returned" && loan.updatedAt === loan.returnedAt ? undefined : decisionAt, state: "done" });
  } else if (loan.status === "declined") {
    steps.push({ key: "declined", kind: "declined", label: "Declined by lender", at: loan.updatedAt, state: "done" });
  } else if (loan.status === "cancelled") {
    steps.push({ key: "cancelled", kind: "cancelled", label: "Cancelled by borrower", at: loan.updatedAt, state: "done" });
  }

  for (const ev of [...events].sort((a, b) => a.createdAt - b.createdAt)) {
    const failed = ev.status === "failed" || ev.eventType === "automation_failed";
    const reminder = ev.eventType === "overdue_reminder_sent";
    steps.push({
      key: `ev-${ev._id}`,
      kind: failed ? "failed" : reminder ? "reminder" : "notification",
      label: failed ? "Automation failed" : reminder ? "Reminder sent" : "Notification sent",
      detail: ev.summary,
      at: ev.createdAt,
      state: failed ? "failed" : "done",
    });
  }

  // Keep lifecycle anchors in order; sort automation events among them by time.
  const anchors = steps.filter((s) => !s.key.startsWith("ev-"));
  const autos = steps.filter((s) => s.key.startsWith("ev-"));
  const ordered: TimelineStep[] = [];
  for (const anchor of anchors) {
    if (anchor.at !== undefined) {
      while (autos.length && autos[0].at !== undefined && autos[0].at < anchor.at && anchor.kind !== "requested") {
        ordered.push(autos.shift()!);
      }
    }
    ordered.push(anchor);
  }
  ordered.push(...autos);

  if (loan.status === "returned") {
    ordered.push({ key: "returned", kind: "returned", label: "Returned", at: loan.returnedAt ?? loan.updatedAt, state: "done" });
  } else if (loan.status === "pending") {
    ordered.push({ key: "waiting", kind: "waiting", label: "Waiting for lender decision", state: "current" });
  } else if (loan.status === "approved") {
    const ctx = getLoanStatusContext(loan, todayIso);
    ordered.push({
      key: "due",
      kind: "due",
      label: ctx.phase === "overdue" ? ctx.detail : `Return due ${formatShortDay(loan.endDate, false)}`,
      detail: ctx.phase === "overdue" ? `Was due ${formatShortDay(loan.endDate, false)}` : ctx.detail,
      state: "current",
    });
  }

  return ordered;
}

/* ------------------------------------------------------------------ */
/* Errors                                                              */
/* ------------------------------------------------------------------ */

/** Extracts a readable message from Convex/client errors. */
export function getErrorMessage(err: unknown, fallback = "Something went wrong"): string {
  const raw = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  if (!raw) return fallback;
  const uncaught = /Uncaught Error:\s*([^\n]+)/.exec(raw);
  if (uncaught) return uncaught[1].trim();
  const firstLine = raw.split("\n")[0].replace(/^\[[^\]]*\]\s*/, "").trim();
  return firstLine || fallback;
}
