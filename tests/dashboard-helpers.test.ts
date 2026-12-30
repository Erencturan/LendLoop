import { describe, expect, it } from "vitest";
import {
  borrowDurationDays,
  buildLoanTimeline,
  computeTabBadges,
  countByAvailability,
  countPendingForTool,
  daysBetweenIso,
  filterTools,
  findToolBorrowContext,
  formatBorrowRange,
  formatResultSummary,
  getErrorMessage,
  getLoanStatusContext,
  hasActiveToolFilters,
  splitLoans,
  toolMatchesKeyword,
  type FilterableTool,
} from "../src/lib/dashboard-helpers";

const TODAY = "2026-12-30";

const tools: (FilterableTool & { id: string })[] = [
  { id: "1", name: "DeWalt Cordless Drill", description: "Includes charger and two batteries", category: "power_tools", condition: "like_new", availability: "available", ownerName: "Ayşe Yılmaz" },
  { id: "2", name: "Hedge Trimmer", description: "Electric, long reach", category: "garden", condition: "good", availability: "borrowed", ownerName: "Mehmet" },
  { id: "3", name: "Stand Mixer", description: "Great for baking bread", category: "kitchen", condition: "fair", availability: "available", ownerName: "Selin" },
  { id: "4", name: "Camping Stove", description: "Compact gas stove", category: "camping", condition: "good", availability: "available", ownerName: "Drill Master" },
  { id: "5", name: "Jack and Lug Wrench", description: "For changing tires", category: "automotive", condition: "good", availability: "borrowed", ownerName: "Can" },
];

describe("keyword search", () => {
  it("matches tool name case-insensitively", () => {
    expect(filterTools(tools, { keyword: "DRILL", category: "all", availability: "all" }).map((t) => t.id)).toEqual(["1", "4"]);
  });

  it("matches description, category label, condition label and lender name", () => {
    expect(toolMatchesKeyword(tools[2], "baking")).toBe(true);
    expect(toolMatchesKeyword(tools[1], "garden")).toBe(true);
    expect(toolMatchesKeyword(tools[0], "like new")).toBe(true);
    expect(toolMatchesKeyword(tools[0], "power_tools")).toBe(true);
    expect(toolMatchesKeyword(tools[4], "can")).toBe(true);
  });

  it("ignores diacritics and requires every token to match", () => {
    expect(toolMatchesKeyword(tools[0], "ayse")).toBe(true);
    expect(toolMatchesKeyword(tools[0], "drill batteries")).toBe(true);
    expect(toolMatchesKeyword(tools[0], "drill mixer")).toBe(false);
  });

  it("treats blank keywords as match-all", () => {
    expect(filterTools(tools, { keyword: "   ", category: "all", availability: "all" })).toHaveLength(5);
  });
});

describe("category + availability filters", () => {
  it("filters by availability", () => {
    expect(filterTools(tools, { keyword: "", category: "all", availability: "available" }).map((t) => t.id)).toEqual(["1", "3", "4"]);
    expect(filterTools(tools, { keyword: "", category: "all", availability: "borrowed" }).map((t) => t.id)).toEqual(["2", "5"]);
  });

  it("combines keyword, category and availability", () => {
    expect(filterTools(tools, { keyword: "stove", category: "camping", availability: "available" }).map((t) => t.id)).toEqual(["4"]);
    expect(filterTools(tools, { keyword: "stove", category: "garden", availability: "all" })).toHaveLength(0);
  });

  it("counts availability within keyword + category scope", () => {
    expect(countByAvailability(tools, { keyword: "", category: "all" })).toEqual({ all: 5, available: 3, borrowed: 2 });
    expect(countByAvailability(tools, { keyword: "drill", category: "all" })).toEqual({ all: 2, available: 2, borrowed: 0 });
    expect(countByAvailability(tools, { keyword: "", category: "garden" })).toEqual({ all: 1, available: 0, borrowed: 1 });
  });

  it("detects active filters and formats the result summary", () => {
    expect(hasActiveToolFilters({ keyword: "", category: "all", availability: "all" })).toBe(false);
    expect(hasActiveToolFilters({ keyword: " ", category: "all", availability: "all" })).toBe(false);
    expect(hasActiveToolFilters({ keyword: "x", category: "all", availability: "all" })).toBe(true);
    expect(hasActiveToolFilters({ keyword: "", category: "garden", availability: "all" })).toBe(true);
    expect(hasActiveToolFilters({ keyword: "", category: "all", availability: "borrowed" })).toBe(true);
    expect(formatResultSummary(3, 12)).toBe("Showing 3 of 12 tools");
    expect(formatResultSummary(0, 1)).toBe("Showing 0 of 1 tool");
  });
});

describe("borrow date range and duration", () => {
  it("counts inclusive days", () => {
    expect(borrowDurationDays("2026-12-30", "2027-01-02")).toBe(4);
    expect(borrowDurationDays("2026-12-30", "2026-12-30")).toBe(1);
    expect(daysBetweenIso("2026-12-30", "2027-01-02")).toBe(3);
  });

  it("formats ranges like 'Dec 30 – Jan 2 · 4 days'", () => {
    expect(formatBorrowRange("2026-12-30", "2027-01-02", TODAY)).toBe("Dec 30, 2026 – Jan 2, 2027 · 4 days");
    expect(formatBorrowRange("2026-12-30", "2026-12-31", TODAY)).toBe("Dec 30 – Dec 31 · 2 days");
    expect(formatBorrowRange("2026-12-30", "2026-12-30", TODAY)).toBe("Dec 30 · 1 day");
  });
});

describe("relative borrow status context", () => {
  const loan = (status: "pending" | "approved" | "returned" | "declined" | "cancelled", startDate: string, endDate: string) => ({ status, startDate, endDate });

  it("describes approved loans: upcoming, active, due today, overdue", () => {
    expect(getLoanStatusContext(loan("approved", "2027-01-01", "2027-01-03"), TODAY)).toMatchObject({ phase: "upcoming", detail: "Starts in 2 days" });
    expect(getLoanStatusContext(loan("approved", "2026-12-31", "2027-01-03"), TODAY).detail).toBe("Starts tomorrow");
    expect(getLoanStatusContext(loan("approved", "2026-12-29", "2027-01-02"), TODAY)).toMatchObject({ phase: "active", detail: "Active · Due in 3 days" });
    expect(getLoanStatusContext(loan("approved", "2026-12-28", "2026-12-31"), TODAY).detail).toBe("Active · Due tomorrow");
    expect(getLoanStatusContext(loan("approved", "2026-12-28", "2026-12-30"), TODAY)).toMatchObject({ phase: "due_today", label: "Due today" });
    expect(getLoanStatusContext(loan("approved", "2026-12-25", "2026-12-28"), TODAY)).toMatchObject({ phase: "overdue", label: "Overdue", detail: "Overdue by 2 days", tone: "danger" });
    expect(getLoanStatusContext(loan("approved", "2026-12-25", "2026-12-29"), TODAY).detail).toBe("Overdue by 1 day");
  });

  it("describes pending and closed loans", () => {
    expect(getLoanStatusContext(loan("pending", "2027-01-01", "2027-01-03"), TODAY).detail).toBe("Awaiting approval · Starts in 2 days");
    expect(getLoanStatusContext(loan("pending", "2026-12-20", "2026-12-22"), TODAY).detail).toBe("Awaiting approval · Requested dates have passed");
    expect(getLoanStatusContext(loan("returned", "2026-12-01", "2026-12-02"), TODAY)).toMatchObject({ label: "Returned", detail: "Returned" });
    expect(getLoanStatusContext(loan("declined", "2026-12-01", "2026-12-02"), TODAY).label).toBe("Declined");
    expect(getLoanStatusContext(loan("cancelled", "2026-12-01", "2026-12-02"), TODAY).label).toBe("Cancelled");
  });

  it("never marks non-approved loans as overdue", () => {
    expect(getLoanStatusContext(loan("returned", "2026-12-01", "2026-12-02"), TODAY).phase).toBe("returned");
    expect(getLoanStatusContext(loan("pending", "2026-12-01", "2026-12-02"), TODAY).phase).toBe("pending");
  });
});

describe("tab badge counters", () => {
  it("counts active/pending requests for My Requests", () => {
    const mine = [{ status: "pending" as const }, { status: "approved" as const }, { status: "returned" as const }, { status: "cancelled" as const }];
    expect(computeTabBadges(mine, []).myRequests).toMatchObject({ count: 2, tone: "neutral" });
    expect(computeTabBadges([{ status: "returned" as const }], []).myRequests).toBeNull();
    expect(computeTabBadges(undefined, undefined)).toEqual({ myRequests: null, incoming: null });
  });

  it("highlights pending incoming requests, falls back to active loans", () => {
    const incoming = [{ status: "pending" as const }, { status: "pending" as const }, { status: "approved" as const }];
    expect(computeTabBadges([], incoming).incoming).toMatchObject({ count: 2, tone: "attention" });
    expect(computeTabBadges([], [{ status: "approved" as const }, { status: "returned" as const }]).incoming).toMatchObject({ count: 1, tone: "neutral" });
    expect(computeTabBadges([], [{ status: "declined" as const }]).incoming).toBeNull();
  });
});

describe("active vs history splitting", () => {
  const mk = (id: string, status: "pending" | "approved" | "returned" | "declined" | "cancelled", startDate: string, updatedAt: number) => ({ id, status, startDate, updatedAt, createdAt: 1 });

  it("splits pending/approved from returned/declined/cancelled", () => {
    const loans = [
      mk("a", "approved", "2027-01-05", 10),
      mk("b", "returned", "2026-12-01", 50),
      mk("c", "pending", "2027-01-02", 20),
      mk("d", "declined", "2026-12-03", 70),
      mk("e", "cancelled", "2026-12-04", 60),
      mk("f", "approved", "2027-01-01", 30),
    ];
    const { active, history } = splitLoans(loans);
    expect(active.map((l) => l.id)).toEqual(["c", "f", "a"]);
    expect(history.map((l) => l.id)).toEqual(["d", "e", "b"]);
  });

  it("does not mutate the input array", () => {
    const loans = [mk("a", "approved", "2027-01-05", 10), mk("c", "pending", "2027-01-02", 20)];
    splitLoans(loans);
    expect(loans.map((l) => l.id)).toEqual(["a", "c"]);
  });
});

describe("tool card borrow context", () => {
  const loans = [
    { toolId: "t1", status: "approved" as const, startDate: "2026-12-28", endDate: "2026-12-29", borrowerName: "Ece" },
    { toolId: "t1", status: "approved" as const, startDate: "2027-01-10", endDate: "2027-01-12", borrowerName: "Mert" },
    { toolId: "t2", status: "pending" as const, startDate: "2027-01-01", endDate: "2027-01-02" },
    { toolId: "t2", status: "pending" as const, startDate: "2027-01-03", endDate: "2027-01-04" },
  ];

  it("prefers the in-progress/overdue approved loan", () => {
    const ctx = findToolBorrowContext("t1", loans, TODAY);
    expect(ctx?.loan.borrowerName).toBe("Ece");
    expect(ctx?.context.detail).toBe("Overdue by 1 day");
  });

  it("falls back to the next upcoming approved loan and ignores pending", () => {
    const ctx = findToolBorrowContext("t1", loans.slice(1), TODAY);
    expect(ctx?.loan.borrowerName).toBe("Mert");
    expect(findToolBorrowContext("t2", loans, TODAY)).toBeNull();
    expect(findToolBorrowContext("t1", undefined, TODAY)).toBeNull();
  });

  it("counts pending requests per tool", () => {
    expect(countPendingForTool("t2", loans)).toBe(2);
    expect(countPendingForTool("t1", loans)).toBe(0);
  });
});

describe("loan lifecycle timeline", () => {
  const base = { startDate: "2026-12-28", endDate: "2027-01-02", createdAt: 1000, updatedAt: 2000 };

  it("orders requested, automation events, approval and current due marker", () => {
    const steps = buildLoanTimeline(
      { ...base, status: "approved" },
      [
        { _id: "e2", eventType: "request_notification_sent", status: "sent", summary: "Approved notice", createdAt: 2500 },
        { _id: "e1", eventType: "request_notification_sent", status: "sent", summary: "New request", createdAt: 1100 },
      ],
      TODAY
    );
    expect(steps.map((s) => s.key)).toEqual(["requested", "ev-e1", "approved", "ev-e2", "due"]);
    expect(steps.at(-1)).toMatchObject({ state: "current" });
  });

  it("shows returned loans ending with Returned and declined/cancelled decisions", () => {
    const returned = buildLoanTimeline({ ...base, status: "returned", updatedAt: 5000, returnedAt: 5000 }, [], TODAY);
    expect(returned.map((s) => s.kind)).toEqual(["requested", "approved", "returned"]);
    const declined = buildLoanTimeline({ ...base, status: "declined" }, [], TODAY);
    expect(declined.map((s) => s.kind)).toEqual(["requested", "declined"]);
    const pending = buildLoanTimeline({ ...base, status: "pending" }, [], TODAY);
    expect(pending.at(-1)).toMatchObject({ kind: "waiting", state: "current" });
  });

  it("flags failed automation and overdue current step", () => {
    const steps = buildLoanTimeline(
      { ...base, endDate: "2026-12-28", status: "approved" },
      [{ _id: "f", eventType: "automation_failed", status: "failed", summary: "Webhook timeout", createdAt: 3000 }],
      TODAY
    );
    expect(steps.find((s) => s.key === "ev-f")).toMatchObject({ kind: "failed", state: "failed" });
    expect(steps.at(-1)?.label).toBe("Overdue by 2 days");
  });
});

describe("error messages", () => {
  it("extracts readable Convex errors", () => {
    expect(getErrorMessage(new Error("[CONVEX M(requests:approve)] [Request ID: abc] Server Error\nUncaught Error: Only pending requests can be approved\n    at handler"))).toBe("Only pending requests can be approved");
    expect(getErrorMessage("plain failure")).toBe("plain failure");
    expect(getErrorMessage(undefined, "fallback")).toBe("fallback");
  });
});
