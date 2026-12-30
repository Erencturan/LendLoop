"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import type { LoanStatus, ToolCategory, ToolCondition } from "@convex/lib/types";
import {
  BadgeCheck,
  Calendar,
  Check,
  Clock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Shield,
  Trash2,
  User,
  X,
} from "lucide-react";
import {
  CATEGORY_LABELS,
  CONDITION_LABELS,
  TOOL_CATEGORIES,
} from "@/lib/constants";
import {
  DEFAULT_TOOL_FILTERS,
  type AvailabilityFilter,
  type ToolFilters,
  computeTabBadges,
  countByAvailability,
  countPendingForTool,
  filterTools,
  findToolBorrowContext,
  formatBorrowRange,
  formatResultSummary,
  getErrorMessage,
  getLoanStatusContext,
  hasActiveToolFilters,
  splitLoans,
  todayIsoUtc,
} from "@/lib/dashboard-helpers";
import { ToolFormModal, type ToolFormValues } from "./ToolFormModal";
import { BorrowRequestModal } from "./BorrowRequestModal";
import { AutomationActivityBadge } from "./AutomationActivityBadge";
import { AdminPanel } from "./AdminPanel";
import { Availability, Brand } from "./Brand";
import { CategoryArtwork, CategoryIcon } from "./CategoryArt";
import { EmptyState } from "./EmptyState";
import { ToastProvider, useToast } from "./Toast";

const sectionCopy: Record<TabKey, { title: string; description: string }> = {
  all: {
    title: "Tools from your neighborhood",
    description: "Find something to borrow, or see what's being shared nearby.",
  },
  my_listings: {
    title: "Your listings",
    description: "Manage the tools you share with your neighbors.",
  },
  my_requests: {
    title: "Your borrow requests",
    description: "Keep track of the tools you've asked to borrow and when to return them.",
  },
  incoming: {
    title: "Requests from neighbors",
    description: "Review requests for your tools and mark loans as returned.",
  },
  admin: {
    title: "Administration",
    description: "Manage lenders, listings, and loans across LendLoop.",
  },
};

type TabKey = "all" | "my_listings" | "my_requests" | "incoming" | "admin";

const AVAILABILITY_OPTIONS: { value: AvailabilityFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "available", label: "Available" },
  { value: "borrowed", label: "Borrowed" },
];

/** Keeps "today" fresh across midnight without re-rendering constantly. */
function useTodayIso(): string {
  const [today, setToday] = useState(() => todayIsoUtc());
  useEffect(() => {
    const id = setInterval(() => setToday(todayIsoUtc()), 60_000);
    return () => clearInterval(id);
  }, []);
  return today;
}

function LoanStatusPill({
  loan,
  todayIso,
}: {
  loan: { status: LoanStatus; startDate: string; endDate: string };
  todayIso: string;
}) {
  const ctx = getLoanStatusContext(loan, todayIso);
  const toneClass =
    ctx.tone === "danger"
      ? "status-overdue"
      : ctx.tone === "pending"
        ? "status-pending"
        : ctx.tone === "positive"
          ? "status-available"
          : "status-neutral";
  return <span className={`status ${toneClass}`}>{ctx.label}</span>;
}

function LoanDateContext({
  loan,
  todayIso,
}: {
  loan: { status: LoanStatus; startDate: string; endDate: string };
  todayIso: string;
}) {
  const ctx = getLoanStatusContext(loan, todayIso);
  const detailClass =
    ctx.tone === "danger"
      ? "text-[#c13515]"
      : ctx.tone === "pending"
        ? "text-[#b45309]"
        : "text-ink";
  return (
    <div className="request-meta flex-wrap">
      <Calendar className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="text-ink">{formatBorrowRange(loan.startDate, loan.endDate, todayIso)}</span>
      <span aria-hidden="true" className="text-[#b0b0b0]">·</span>
      <span className={`inline-flex items-center gap-1 font-medium ${detailClass}`}>
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {ctx.detail}
      </span>
    </div>
  );
}

function GroupHeading({
  id,
  title,
  count,
  hint,
}: {
  id: string;
  title: string;
  count: number;
  hint?: string;
}) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h3 id={id} className="text-base font-semibold text-ink">
        {title}
      </h3>
      <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-surface-strong px-1.5 py-0.5 text-[11px] leading-none font-semibold text-ink">
        {count}
      </span>
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </div>
  );
}

export function DashboardClient() {
  return (
    <ToastProvider>
      <DashboardInner />
    </ToastProvider>
  );
}

function DashboardInner() {
  const toast = useToast();
  const todayIso = useTodayIso();
  const [activeTab, setActiveTab] = useState<TabKey>("all");
  const [filters, setFilters] = useState<ToolFilters>(DEFAULT_TOOL_FILTERS);
  const searchRef = useRef<HTMLInputElement>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingTool, setEditingTool] = useState<{
    _id: Id<"tools">;
    name: string;
    category: ToolCategory;
    condition: ToolCondition;
    description: string;
  } | null>(null);
  const [borrowingTool, setBorrowingTool] = useState<{
    _id: Id<"tools">;
    name: string;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const syncCurrentUser = useMutation(api.users.syncCurrentUser);
  const currentUser = useQuery(api.users.getCurrentUser);

  // Fetch every tool once and filter client-side so search, category and
  // availability counts update instantly without extra round-trips.
  const allTools = useQuery(api.tools.listAuthenticated, currentUser ? {} : "skip");
  const myListings = useQuery(api.tools.listMine, currentUser ? {} : "skip");
  const myRequests = useQuery(api.requests.listMine, currentUser ? {} : "skip");
  const incomingRequests = useQuery(
    api.requests.listIncoming,
    currentUser ? {} : "skip"
  );

  const createTool = useMutation(api.tools.create);
  const updateTool = useMutation(api.tools.update);
  const removeTool = useMutation(api.tools.remove);
  const createRequest = useMutation(api.requests.create);
  const approveRequest = useMutation(api.requests.approve);
  const declineRequest = useMutation(api.requests.decline);
  const markReturned = useMutation(api.requests.markReturned);
  const cancelRequest = useMutation(api.requests.cancel);

  useEffect(() => {
    void syncCurrentUser().catch(() => {
      // Handled when auth session initializes
    });
  }, [syncCurrentUser]);

  async function runAction(
    fn: () => Promise<unknown>,
    messages: { success: string; error: string }
  ) {
    setActionError(null);
    try {
      await fn();
      toast.success(messages.success);
    } catch (err) {
      const message = getErrorMessage(err, messages.error);
      setActionError(message);
      toast.error(`${messages.error}: ${message}`);
    }
  }

  const badges = computeTabBadges(myRequests, incomingRequests);

  const visibleTools = useMemo(
    () => (allTools ? filterTools(allTools, filters) : []),
    [allTools, filters]
  );
  const availabilityCounts = useMemo(
    () =>
      countByAvailability(allTools ?? [], {
        keyword: filters.keyword,
        category: filters.category,
      }),
    [allTools, filters.keyword, filters.category]
  );
  const filtersActive = hasActiveToolFilters(filters);

  function resetFilters() {
    setFilters(DEFAULT_TOOL_FILTERS);
  }

  const tabs: {
    key: TabKey;
    label: string;
    badge?: { count: number; tone: "attention" | "neutral"; description: string } | null;
  }[] = [
    { key: "all", label: "All Tools" },
    {
      key: "my_listings",
      label: "My Listings",
      badge:
        myListings && myListings.length > 0
          ? { count: myListings.length, tone: "neutral", description: `${myListings.length} listings` }
          : null,
    },
    { key: "my_requests", label: "My Requests", badge: badges.myRequests },
    { key: "incoming", label: "Incoming Requests", badge: badges.incoming },
  ];

  if (currentUser?.role === "admin") {
    tabs.push({ key: "admin", label: "Admin" });
  }

  const copy = sectionCopy[activeTab];

  const myRequestGroups = useMemo(() => splitLoans(myRequests ?? []), [myRequests]);
  const incomingGroups = useMemo(
    () => splitLoans(incomingRequests ?? []),
    [incomingRequests]
  );

  return (
    <div className="min-h-screen bg-white">
      <header className="site-header">
        <div className="container-page flex h-[72px] items-center justify-between gap-4">
          <Brand />
          <div className="flex min-w-0 items-center gap-2 sm:gap-4">
            {currentUser?.role === "admin" && (
              <span className="hidden items-center gap-1.5 rounded-full bg-surface-strong px-3 py-1.5 text-xs font-medium text-ink sm:inline-flex">
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                Admin
              </span>
            )}
            {currentUser?.isTrustedLender && (
              <span className="hidden items-center gap-1.5 rounded-full bg-surface-strong px-3 py-1.5 text-xs font-medium text-ink sm:inline-flex">
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Trusted Lender
              </span>
            )}
            <nav aria-label="Main navigation" className="flex items-center gap-1">
              <Link href="/" className="nav-link hidden md:inline-flex">Home</Link>
              <Link href="/dashboard" aria-current="page" className="nav-link">Dashboard</Link>
            </nav>
            <div className="flex h-10 w-10 items-center justify-center rounded-full border border-line-strong">
              <UserButton />
            </div>
          </div>
        </div>
      </header>

      <main className="container-page pt-8 pb-16 sm:pt-10">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold text-ink sm:text-[36px] sm:leading-tight">
              Borrow and lend locally
            </h1>
            <p className="mt-2 text-[15px] text-muted">
              Find the tools you need and share yours with neighbors.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="btn-primary"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            List a Tool
          </button>
        </div>

        <nav aria-label="Dashboard sections" className="no-scrollbar flex gap-6 overflow-x-auto border-b border-line sm:gap-8">
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => {
                  setActionError(null);
                  setActiveTab(tab.key);
                }}
                className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-0.5 pb-4 text-sm font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? "border-brand text-ink"
                    : "border-transparent text-muted hover:border-line-strong hover:text-ink"
                }`}
              >
                {tab.label}
                {tab.badge && tab.badge.count > 0 && (
                  <span
                    aria-label={tab.badge.description}
                    title={tab.badge.description}
                    className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] leading-none font-semibold ${
                      tab.badge.tone === "attention"
                        ? "bg-brand text-white"
                        : "bg-surface-strong text-ink"
                    }`}
                  >
                    {tab.badge.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {actionError && (
          <div role="alert" className="error-message mt-5">
            {actionError}
          </div>
        )}

        <div className="mt-7">
          {activeTab !== "admin" && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="section-title">{copy.title}</h2>
                <p className="mt-1 text-sm text-muted">{copy.description}</p>
              </div>
            </div>
          )}

          {activeTab === "all" && (
            <div>
              <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
                <div className="search-shell relative flex-1">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-4 h-[18px] w-[18px] -translate-y-1/2 text-ink"
                    aria-hidden="true"
                  />
                  <input
                    ref={searchRef}
                    type="search"
                    role="searchbox"
                    aria-label="Search tools by name, description, category, condition, or lender"
                    placeholder="Search tools, categories, or lenders"
                    autoComplete="off"
                    value={filters.keyword}
                    onChange={(e) =>
                      setFilters((f) => ({ ...f, keyword: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Escape" && filters.keyword) {
                        e.preventDefault();
                        setFilters((f) => ({ ...f, keyword: "" }));
                      }
                    }}
                    className="h-12 w-full rounded-full border border-line-strong bg-white pr-12 pl-11 text-sm text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition-shadow placeholder:text-[#717171] hover:shadow-[0_2px_6px_rgba(0,0,0,0.08)] focus:border-ink focus:shadow-[0_2px_8px_rgba(0,0,0,0.1)] focus:outline-none"
                  />
                  {filters.keyword && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => {
                        setFilters((f) => ({ ...f, keyword: "" }));
                        searchRef.current?.focus();
                      }}
                      className="absolute top-1/2 right-2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-ink transition-colors hover:bg-surface-strong"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div
                  role="group"
                  aria-label="Filter by availability"
                  className="inline-flex shrink-0 self-start rounded-full bg-surface-strong p-1 lg:self-auto"
                >
                  {AVAILABILITY_OPTIONS.map((opt) => {
                    const selected = filters.availability === opt.value;
                    const count = availabilityCounts[opt.value];
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={selected}
                        aria-label={`${opt.label}: ${count} ${count === 1 ? "tool" : "tools"}`}
                        onClick={() =>
                          setFilters((f) => ({ ...f, availability: opt.value }))
                        }
                        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium transition-colors ${
                          selected
                            ? "bg-white text-ink shadow-[0_1px_3px_rgba(0,0,0,0.12)]"
                            : "text-muted hover:text-ink"
                        }`}
                      >
                        {opt.label}
                        <span
                          aria-hidden="true"
                          className={`text-xs tabular-nums ${selected ? "text-ink" : "text-muted"}`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div role="group" aria-label="Filter by category" className="no-scrollbar mb-4 flex gap-2 overflow-x-auto pb-1">
                <button
                  type="button"
                  aria-pressed={filters.category === "all"}
                  onClick={() => setFilters((f) => ({ ...f, category: "all" }))}
                  className="filter-pill"
                >
                  All Categories
                </button>
                {TOOL_CATEGORIES.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    aria-pressed={filters.category === c.value}
                    onClick={() => setFilters((f) => ({ ...f, category: c.value }))}
                    className="filter-pill"
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              {allTools !== undefined && allTools.length > 0 && (
                <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-muted" aria-live="polite">
                    {formatResultSummary(visibleTools.length, allTools.length)}
                    {filters.keyword.trim() && (
                      <>
                        {" "}for <span className="font-medium text-ink">“{filters.keyword.trim()}”</span>
                      </>
                    )}
                  </p>
                  {filtersActive && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-semibold text-ink underline underline-offset-4 hover:bg-surface-strong"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Reset filters
                    </button>
                  )}
                </div>
              )}

              {allTools === undefined ? (
                <p className="text-sm text-muted">Loading tools...</p>
              ) : allTools.length === 0 ? (
                <EmptyState
                  art="tools"
                  title="No tools listed yet"
                  description="Be the first to share a tool with your neighbors."
                  action={
                    <button type="button" onClick={() => setShowCreateModal(true)} className="btn-primary">
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      List a tool
                    </button>
                  }
                />
              ) : visibleTools.length === 0 ? (
                <EmptyState
                  art="search"
                  title="No tools match your filters"
                  description="Try a different keyword, category, or availability."
                  action={
                    <button type="button" onClick={resetFilters} className="btn-secondary">
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      Clear filters
                    </button>
                  }
                />
              ) : (
                <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {visibleTools.map((tool) => {
                    const borrowed = tool.availability === "borrowed";
                    const borrowCtx = borrowed
                      ? findToolBorrowContext(
                          tool._id,
                          tool.isOwnTool ? incomingRequests : myRequests,
                          todayIso
                        )
                      : null;
                    const pendingOnMine = tool.isOwnTool
                      ? countPendingForTool(tool._id, incomingRequests)
                      : 0;
                    const myPending = !tool.isOwnTool
                      ? countPendingForTool(tool._id, myRequests)
                      : 0;
                    return (
                      <article
                        key={tool._id}
                        className="tool-card"
                      >
                        <div className="relative">
                          <CategoryArtwork category={tool.category} className="h-36" />
                          <div className="absolute top-3 left-3">
                            <Availability availability={tool.availability} />
                          </div>
                        </div>
                        <div className="flex flex-1 flex-col p-5">
                          <p className="text-[13px] text-muted">
                            {CATEGORY_LABELS[tool.category]}
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            {CONDITION_LABELS[tool.condition]}
                          </p>
                          <h3 className="mt-1 text-lg font-semibold break-words text-ink">
                            {tool.name}
                          </h3>
                          <p className="mt-2 text-sm leading-6 break-words text-muted">
                            {tool.description}
                          </p>

                          {(borrowCtx || pendingOnMine > 0 || myPending > 0 || !borrowed) && (
                            <div className="mt-3 space-y-1 text-[13px]">
                              {!borrowed && !borrowCtx && (
                                <p className="flex items-center gap-1.5 text-[#1b5e20]">
                                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  Ready to borrow
                                </p>
                              )}
                              {borrowCtx && (
                                <p className={`flex items-start gap-1.5 ${borrowCtx.context.tone === "danger" ? "text-[#c13515]" : "text-ink"}`}>
                                  <Calendar className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span>
                                    {tool.isOwnTool && borrowCtx.loan.borrowerName
                                      ? `With ${borrowCtx.loan.borrowerName} · `
                                      : "Your loan · "}
                                    {formatBorrowRange(borrowCtx.loan.startDate, borrowCtx.loan.endDate, todayIso)}
                                    <span className="block text-muted">{borrowCtx.context.detail}</span>
                                  </span>
                                </p>
                              )}
                              {borrowed && !borrowCtx && (
                                <p className="flex items-center gap-1.5 text-muted">
                                  <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  Currently out on loan
                                </p>
                              )}
                              {pendingOnMine > 0 && (
                                <p className="font-medium text-[#b45309]">
                                  {pendingOnMine} pending {pendingOnMine === 1 ? "request" : "requests"} to review
                                </p>
                              )}
                              {myPending > 0 && (
                                <p className="font-medium text-[#b45309]">
                                  Your request is awaiting approval
                                </p>
                              )}
                            </div>
                          )}

                          <div className="mt-auto pt-4">
                            <div className="border-t border-line pt-4">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                                <div className="flex min-w-0 items-center gap-2">
                                  <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-strong text-xs font-semibold text-ink uppercase">
                                    {tool.ownerName.trim().charAt(0) || "N"}
                                  </span>
                                  <span className="truncate text-muted">
                                    Lender: <span className="font-medium text-ink">{tool.ownerName}</span>
                                  </span>
                                </div>
                                {tool.ownerIsTrustedLender && (
                                  <span className="inline-flex items-center gap-1 font-medium text-ink">
                                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                    Trusted Lender
                                  </span>
                                )}
                              </div>
                              {!tool.isOwnTool ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setBorrowingTool({
                                      _id: tool._id,
                                      name: tool.name,
                                    })
                                  }
                                  className="btn-primary mt-4 w-full py-2.5"
                                >
                                  Request to Borrow
                                </button>
                              ) : (
                                <p className="mt-4 rounded-xl bg-surface py-2.5 text-center text-sm font-medium text-muted">
                                  Your listing
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === "my_listings" && (
            <div className="space-y-4">
              {myListings === undefined ? (
                <p className="text-sm text-muted">Loading your tools...</p>
              ) : myListings.length === 0 ? (
                <EmptyState
                  art="listings"
                  title="You haven't listed any tools yet"
                  description="Share a tool you rarely use and help a neighbor finish their project."
                  action={
                    <button
                      type="button"
                      onClick={() => setShowCreateModal(true)}
                      className="btn-primary"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      List a tool
                    </button>
                  }
                />
              ) : (
                myListings.map((tool) => {
                  const borrowCtx =
                    tool.availability === "borrowed"
                      ? findToolBorrowContext(tool._id, incomingRequests, todayIso)
                      : null;
                  const pending = countPendingForTool(tool._id, incomingRequests);
                  return (
                    <article
                      key={tool._id}
                      className="panel flex flex-wrap items-center justify-between gap-5 p-5 sm:p-6"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-4 sm:gap-5">
                        <CategoryIcon category={tool.category} className="h-16 w-16 sm:h-20 sm:w-20" />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                            <h3 className="text-base font-semibold break-words text-ink sm:text-lg">
                              {tool.name}
                            </h3>
                            <Availability availability={tool.availability} />
                            {borrowCtx?.context.phase === "overdue" && (
                              <span className="status status-overdue">Overdue</span>
                            )}
                          </div>
                          <p className="mt-1 text-[13px] text-muted">
                            {CATEGORY_LABELS[tool.category]} · {CONDITION_LABELS[tool.condition]}
                          </p>
                          <p className="mt-2 text-sm leading-6 break-words text-muted">
                            {tool.description}
                          </p>
                          <div className="mt-2 space-y-1 text-[13px]">
                            {borrowCtx ? (
                              <p className={`flex items-start gap-1.5 ${borrowCtx.context.tone === "danger" ? "font-medium text-[#c13515]" : "text-ink"}`}>
                                <Calendar className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>
                                  {borrowCtx.loan.borrowerName ? `Borrowed by ${borrowCtx.loan.borrowerName} · ` : ""}
                                  {formatBorrowRange(borrowCtx.loan.startDate, borrowCtx.loan.endDate, todayIso)}
                                  <span className="text-muted"> · </span>
                                  {borrowCtx.context.detail}
                                </span>
                              </p>
                            ) : tool.availability === "borrowed" ? (
                              <p className="flex items-center gap-1.5 text-muted">
                                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                Currently out on loan
                              </p>
                            ) : (
                              <p className="flex items-center gap-1.5 text-[#1b5e20]">
                                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                Available for neighbors to borrow
                              </p>
                            )}
                            {pending > 0 && (
                              <button
                                type="button"
                                onClick={() => setActiveTab("incoming")}
                                className="font-medium text-[#b45309] underline-offset-4 hover:underline"
                              >
                                {pending} pending {pending === 1 ? "request" : "requests"} awaiting your review
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex w-full items-center gap-2 sm:w-auto">
                        <button
                          type="button"
                          onClick={() => setEditingTool(tool)}
                          className="btn-secondary"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            runAction(() => removeTool({ toolId: tool._id }), {
                              success: `“${tool.name}” was removed from your listings`,
                              error: "Couldn't delete tool",
                            })
                          }
                          className="btn-danger"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                          Delete
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          )}

          {activeTab === "my_requests" && (
            <div className="space-y-8">
              {myRequests === undefined ? (
                <p className="text-sm text-muted">Loading requests...</p>
              ) : myRequests.length === 0 ? (
                <EmptyState
                  art="requests"
                  title="You haven't requested to borrow any tools yet"
                  description="Browse tools from your neighbors and send a request with your dates."
                  action={
                    <button type="button" onClick={() => setActiveTab("all")} className="btn-primary">
                      <Search className="h-4 w-4" aria-hidden="true" />
                      Browse tools
                    </button>
                  }
                />
              ) : (
                <>
                  <section aria-labelledby="my-requests-active" className="space-y-4">
                    <GroupHeading
                      id="my-requests-active"
                      title="Active & Pending"
                      count={myRequestGroups.active.length}
                    />
                    {myRequestGroups.active.length === 0 ? (
                      <p className="rounded-2xl border border-dashed border-line-strong px-5 py-6 text-center text-sm text-muted">
                        No active or pending requests right now.
                      </p>
                    ) : (
                      myRequestGroups.active.map((req) => (
                        <article key={req._id} className="panel p-5 sm:p-6">
                          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-3">
                                <h3 className="text-lg font-semibold break-words text-ink">
                                  {req.toolName}
                                </h3>
                                <LoanStatusPill loan={req} todayIso={todayIso} />
                              </div>
                              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                <p className="request-meta">
                                  <User className="h-4 w-4 shrink-0" aria-hidden="true" />
                                  <span>
                                    Lender: <span className="font-medium text-ink">{req.ownerName}</span>
                                    {req.ownerIsTrustedLender ? " · Trusted Lender" : ""}
                                  </span>
                                </p>
                                <LoanDateContext loan={req} todayIso={todayIso} />
                              </div>
                              {req.note && (
                                <p className="mt-4 rounded-xl bg-surface px-4 py-3 text-sm leading-6 break-words text-muted">
                                  <span className="font-medium text-ink">Note: </span>
                                  {req.note}
                                </p>
                              )}
                            </div>
                            {req.status === "pending" && (
                              <div className="flex shrink-0 items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    runAction(() => cancelRequest({ requestId: req._id }), {
                                      success: `Your request for “${req.toolName}” was cancelled`,
                                      error: "Couldn't cancel request",
                                    })
                                  }
                                  className="btn-secondary"
                                >
                                  Cancel
                                </button>
                              </div>
                            )}
                          </div>
                          <AutomationActivityBadge loan={req} events={req.automationEvents} todayIso={todayIso} />
                        </article>
                      ))
                    )}
                  </section>

                  {myRequestGroups.history.length > 0 && (
                    <section aria-labelledby="my-requests-history" className="space-y-4">
                      <GroupHeading
                        id="my-requests-history"
                        title="Borrow History"
                        count={myRequestGroups.history.length}
                        hint="Returned, declined, and cancelled requests"
                      />
                      {myRequestGroups.history.map((req) => (
                        <article key={req._id} className="panel bg-surface/40 p-5 sm:p-6">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-3">
                              <h3 className="text-lg font-semibold break-words text-ink">
                                {req.toolName}
                              </h3>
                              <LoanStatusPill loan={req} todayIso={todayIso} />
                            </div>
                            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                              <p className="request-meta">
                                <User className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>
                                  Lender: <span className="font-medium text-ink">{req.ownerName}</span>
                                  {req.ownerIsTrustedLender ? " · Trusted Lender" : ""}
                                </span>
                              </p>
                              <LoanDateContext loan={req} todayIso={todayIso} />
                            </div>
                            {req.note && (
                              <p className="mt-4 rounded-xl bg-surface px-4 py-3 text-sm leading-6 break-words text-muted">
                                <span className="font-medium text-ink">Note: </span>
                                {req.note}
                              </p>
                            )}
                          </div>
                          <AutomationActivityBadge loan={req} events={req.automationEvents} todayIso={todayIso} />
                        </article>
                      ))}
                    </section>
                  )}
                </>
              )}
            </div>
          )}

          {activeTab === "incoming" && (
            <div className="space-y-8">
              {incomingRequests === undefined ? (
                <p className="text-sm text-muted">
                  Loading incoming requests...
                </p>
              ) : incomingRequests.length === 0 ? (
                <EmptyState
                  art="incoming"
                  title="No borrow requests on your tools yet"
                  description={
                    myListings && myListings.length === 0
                      ? "List a tool so neighbors can ask to borrow it."
                      : "When a neighbor asks to borrow one of your tools, it will show up here."
                  }
                  action={
                    myListings && myListings.length === 0 ? (
                      <button type="button" onClick={() => setShowCreateModal(true)} className="btn-primary">
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        List a tool
                      </button>
                    ) : (
                      <button type="button" onClick={() => setActiveTab("my_listings")} className="btn-secondary">
                        View my listings
                      </button>
                    )
                  }
                />
              ) : (
                <>
                  <section aria-labelledby="incoming-active" className="space-y-4">
                    <GroupHeading
                      id="incoming-active"
                      title="Active & Pending"
                      count={incomingGroups.active.length}
                    />
                    {incomingGroups.active.length === 0 ? (
                      <p className="rounded-2xl border border-dashed border-line-strong px-5 py-6 text-center text-sm text-muted">
                        Nothing needs your attention right now.
                      </p>
                    ) : (
                      incomingGroups.active.map((req) => (
                        <article key={req._id} className="panel p-5 sm:p-6">
                          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-3">
                                <h3 className="text-lg font-semibold break-words text-ink">
                                  {req.toolName}
                                </h3>
                                <LoanStatusPill loan={req} todayIso={todayIso} />
                              </div>
                              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                <p className="request-meta">
                                  <User className="h-4 w-4 shrink-0" aria-hidden="true" />
                                  <span>
                                    Borrower: <span className="font-medium text-ink">{req.borrowerName}</span>
                                  </span>
                                </p>
                                <LoanDateContext loan={req} todayIso={todayIso} />
                              </div>
                              {req.note && (
                                <p className="mt-4 rounded-xl bg-surface px-4 py-3 text-sm leading-6 break-words text-muted">
                                  <span className="font-medium text-ink">Note: </span>
                                  {req.note}
                                </p>
                              )}
                            </div>

                            {(req.status === "pending" || req.status === "approved") && (
                              <div className="flex shrink-0 flex-wrap items-center gap-2 lg:border-l lg:border-line lg:pl-6">
                                {req.status === "pending" && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        runAction(() => declineRequest({ requestId: req._id }), {
                                          success: `Declined ${req.borrowerName}'s request for “${req.toolName}”`,
                                          error: "Couldn't decline request",
                                        })
                                      }
                                      className="btn-secondary"
                                    >
                                      <X className="h-4 w-4" aria-hidden="true" />
                                      Decline
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        runAction(() => approveRequest({ requestId: req._id }), {
                                          success: `Approved ${req.borrowerName}'s request for “${req.toolName}”`,
                                          error: "Couldn't approve request",
                                        })
                                      }
                                      className="btn-primary py-2.5"
                                    >
                                      <Check className="h-4 w-4" aria-hidden="true" />
                                      Approve
                                    </button>
                                  </>
                                )}
                                {req.status === "approved" && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      runAction(() => markReturned({ requestId: req._id }), {
                                        success: `“${req.toolName}” marked as returned`,
                                        error: "Couldn't mark as returned",
                                      })
                                    }
                                    className="btn-secondary"
                                  >
                                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                                    Mark Returned
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                          <AutomationActivityBadge loan={req} events={req.automationEvents} todayIso={todayIso} />
                        </article>
                      ))
                    )}
                  </section>

                  {incomingGroups.history.length > 0 && (
                    <section aria-labelledby="incoming-history" className="space-y-4">
                      <GroupHeading
                        id="incoming-history"
                        title="Borrow History"
                        count={incomingGroups.history.length}
                        hint="Returned, declined, and cancelled requests"
                      />
                      {incomingGroups.history.map((req) => (
                        <article key={req._id} className="panel p-5 sm:p-6">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-3">
                              <h3 className="text-lg font-semibold break-words text-ink">
                                {req.toolName}
                              </h3>
                              <LoanStatusPill loan={req} todayIso={todayIso} />
                            </div>
                            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                              <p className="request-meta">
                                <User className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>
                                  Borrower: <span className="font-medium text-ink">{req.borrowerName}</span>
                                </span>
                              </p>
                              <LoanDateContext loan={req} todayIso={todayIso} />
                            </div>
                            {req.note && (
                              <p className="mt-4 rounded-xl bg-surface px-4 py-3 text-sm leading-6 break-words text-muted">
                                <span className="font-medium text-ink">Note: </span>
                                {req.note}
                              </p>
                            )}
                          </div>
                          <AutomationActivityBadge loan={req} events={req.automationEvents} todayIso={todayIso} />
                        </article>
                      ))}
                    </section>
                  )}
                </>
              )}
            </div>
          )}

          {activeTab === "admin" && currentUser?.role === "admin" && (
            <AdminPanel />
          )}
        </div>
      </main>

      {showCreateModal && (
        <ToolFormModal
          title="List a Tool"
          onClose={() => setShowCreateModal(false)}
          onSubmit={async (values: ToolFormValues) => {
            try {
              await createTool(values);
              toast.success(`“${values.name.trim()}” is now listed`);
            } catch (err) {
              toast.error(`Couldn't list tool: ${getErrorMessage(err, "please try again")}`);
              throw err;
            }
          }}
        />
      )}

      {editingTool && (
        <ToolFormModal
          title="Edit Tool"
          initialValues={editingTool}
          onClose={() => setEditingTool(null)}
          onSubmit={async (values: ToolFormValues) => {
            try {
              await updateTool({ toolId: editingTool._id, ...values });
              toast.success(`“${values.name.trim()}” was updated`);
            } catch (err) {
              toast.error(`Couldn't update tool: ${getErrorMessage(err, "please try again")}`);
              throw err;
            }
          }}
        />
      )}

      {borrowingTool && (
        <BorrowRequestModal
          toolName={borrowingTool.name}
          onClose={() => setBorrowingTool(null)}
          onSubmit={async (values) => {
            try {
              await createRequest({
                toolId: borrowingTool._id,
                ...values,
              });
              toast.success(`Request sent for “${borrowingTool.name}”`);
            } catch (err) {
              toast.error(`Couldn't send request: ${getErrorMessage(err, "please try again")}`);
              throw err;
            }
          }}
        />
      )}
    </div>
  );
}
