"use client";

import { useEffect, useState } from "react";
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
  Pencil,
  Plus,
  RotateCcw,
  Shield,
  Trash2,
  User,
  X,
} from "lucide-react";
import {
  CATEGORY_LABELS,
  CONDITION_LABELS,
  LOAN_STATUS_STYLES,
  TOOL_CATEGORIES,
  formatDateRange,
} from "@/lib/constants";
import { ToolFormModal, type ToolFormValues } from "./ToolFormModal";
import { BorrowRequestModal } from "./BorrowRequestModal";
import { AutomationActivityBadge } from "./AutomationActivityBadge";
import { AdminPanel } from "./AdminPanel";
import { Availability, Brand } from "./Brand";
import { CategoryArtwork, CategoryIcon } from "./CategoryArt";

function LoanStatusBadge({ status }: { status: LoanStatus }) {
  const badge = LOAN_STATUS_STYLES[status];
  return <span className={`status ${badge.className}`}>{badge.label}</span>;
}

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

export function DashboardClient() {
  const [activeTab, setActiveTab] = useState<TabKey>("all");
  const [categoryFilter, setCategoryFilter] = useState<ToolCategory | "all">(
    "all"
  );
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

  const allTools = useQuery(
    api.tools.listAuthenticated,
    currentUser
      ? { category: categoryFilter === "all" ? undefined : categoryFilter }
      : "skip"
  );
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

  async function runAction(fn: () => Promise<unknown>) {
    setActionError(null);
    try {
      await fn();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Action failed");
    }
  }

  const tabs: { key: TabKey; label: string; badge?: number }[] = [
    { key: "all", label: "All Tools" },
    { key: "my_listings", label: "My Listings", badge: myListings?.length },
    { key: "my_requests", label: "My Requests", badge: myRequests?.length },
    {
      key: "incoming",
      label: "Incoming Requests",
      badge: incomingRequests?.filter((r) => r.status === "pending").length,
    },
  ];

  if (currentUser?.role === "admin") {
    tabs.push({ key: "admin", label: "Admin" });
  }

  const copy = sectionCopy[activeTab];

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
                {typeof tab.badge === "number" && tab.badge > 0 && (
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-surface-strong px-1.5 py-0.5 text-[11px] leading-none font-semibold text-ink">
                    {tab.badge}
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
              <div role="group" aria-label="Filter by category" className="no-scrollbar mb-6 flex gap-2 overflow-x-auto pb-1">
                <button
                  type="button"
                  aria-pressed={categoryFilter === "all"}
                  onClick={() => setCategoryFilter("all")}
                  className="filter-pill"
                >
                  All Categories
                </button>
                {TOOL_CATEGORIES.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    aria-pressed={categoryFilter === c.value}
                    onClick={() => setCategoryFilter(c.value)}
                    className="filter-pill"
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              {allTools === undefined ? (
                <p className="text-sm text-muted">Loading tools...</p>
              ) : allTools.length === 0 ? (
                <p className="empty-state">No tools match this filter.</p>
              ) : (
                <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {allTools.map((tool) => (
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
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === "my_listings" && (
            <div className="space-y-4">
              {myListings === undefined ? (
                <p className="text-sm text-muted">Loading your tools...</p>
              ) : myListings.length === 0 ? (
                <div className="empty-state">
                  <p>You haven&apos;t listed any tools yet.</p>
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(true)}
                    className="btn-primary mt-4"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    List Your First Tool
                  </button>
                </div>
              ) : (
                myListings.map((tool) => (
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
                        </div>
                        <p className="mt-1 text-[13px] text-muted">
                          {CATEGORY_LABELS[tool.category]} · {CONDITION_LABELS[tool.condition]}
                        </p>
                        <p className="mt-2 text-sm leading-6 break-words text-muted">
                          {tool.description}
                        </p>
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
                          runAction(() => removeTool({ toolId: tool._id }))
                        }
                        className="btn-danger"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        Delete
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          )}

          {activeTab === "my_requests" && (
            <div className="space-y-4">
              {myRequests === undefined ? (
                <p className="text-sm text-muted">Loading requests...</p>
              ) : myRequests.length === 0 ? (
                <p className="empty-state">
                  You haven&apos;t requested to borrow any tools yet.
                </p>
              ) : (
                myRequests.map((req) => (
                  <article key={req._id} className="panel p-5 sm:p-6">
                    <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-3">
                          <h3 className="text-lg font-semibold break-words text-ink">
                            {req.toolName}
                          </h3>
                          <LoanStatusBadge status={req.status} />
                        </div>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <p className="request-meta">
                            <User className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>
                              Lender: <span className="font-medium text-ink">{req.ownerName}</span>
                              {req.ownerIsTrustedLender ? " · Trusted Lender" : ""}
                            </span>
                          </p>
                          <p className="request-meta">
                            <Calendar className="h-4 w-4 shrink-0" aria-hidden="true" />
                            {formatDateRange(req.startDate, req.endDate)}
                          </p>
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
                              runAction(() =>
                                cancelRequest({ requestId: req._id })
                              )
                            }
                            className="btn-secondary"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                    <AutomationActivityBadge events={req.automationEvents} />
                  </article>
                ))
              )}
            </div>
          )}

          {activeTab === "incoming" && (
            <div className="space-y-4">
              {incomingRequests === undefined ? (
                <p className="text-sm text-muted">
                  Loading incoming requests...
                </p>
              ) : incomingRequests.length === 0 ? (
                <p className="empty-state">
                  No borrow requests on your tools yet.
                </p>
              ) : (
                incomingRequests.map((req) => (
                  <article key={req._id} className="panel p-5 sm:p-6">
                    <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-3">
                          <h3 className="text-lg font-semibold break-words text-ink">
                            {req.toolName}
                          </h3>
                          <LoanStatusBadge status={req.status} />
                        </div>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <p className="request-meta">
                            <User className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>
                              Borrower: <span className="font-medium text-ink">{req.borrowerName}</span>
                            </span>
                          </p>
                          <p className="request-meta">
                            <Calendar className="h-4 w-4 shrink-0" aria-hidden="true" />
                            {formatDateRange(req.startDate, req.endDate)}
                          </p>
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
                                  runAction(() =>
                                    declineRequest({ requestId: req._id })
                                  )
                                }
                                className="btn-secondary"
                              >
                                <X className="h-4 w-4" aria-hidden="true" />
                                Decline
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  runAction(() =>
                                    approveRequest({ requestId: req._id })
                                  )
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
                                runAction(() =>
                                  markReturned({ requestId: req._id })
                                )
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
                    <AutomationActivityBadge events={req.automationEvents} />
                  </article>
                ))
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
            await createTool(values);
          }}
        />
      )}

      {editingTool && (
        <ToolFormModal
          title="Edit Tool"
          initialValues={editingTool}
          onClose={() => setEditingTool(null)}
          onSubmit={async (values: ToolFormValues) => {
            await updateTool({ toolId: editingTool._id, ...values });
          }}
        />
      )}

      {borrowingTool && (
        <BorrowRequestModal
          toolName={borrowingTool.name}
          onClose={() => setBorrowingTool(null)}
          onSubmit={async (values) => {
            await createRequest({
              toolId: borrowingTool._id,
              ...values,
            });
          }}
        />
      )}
    </div>
  );
}
