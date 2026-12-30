"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import type { ToolCategory, ToolCondition } from "@convex/lib/types";
import {
  Award,
  Check,
  Edit3,
  Plus,
  RotateCcw,
  Shield,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import {
  CATEGORY_LABELS,
  CONDITION_LABELS,
  LOAN_STATUS_STYLES,
  TOOL_CATEGORIES,
} from "@/lib/constants";
import { ToolFormModal, type ToolFormValues } from "./ToolFormModal";
import { BorrowRequestModal } from "./BorrowRequestModal";
import { AutomationActivityBadge } from "./AutomationActivityBadge";
import { AdminPanel } from "./AdminPanel";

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

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
                <Wrench className="h-4 w-4" />
              </div>
              <span className="font-bold tracking-tight text-slate-900">
                LendLoop
              </span>
            </Link>
            {currentUser?.role === "admin" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                <Shield className="h-3 w-3" />
                Admin
              </span>
            )}
            {currentUser?.isTrustedLender && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                <Award className="h-3 w-3" />
                Trusted Lender
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              List a Tool
            </button>
            <UserButton />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        <nav className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setActionError(null);
                  setActiveTab(tab.key);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
                }`}
              >
                {tab.label}
                {typeof tab.badge === "number" && tab.badge > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-xs ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {actionError && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
            {actionError}
          </div>
        )}

        <div className="mt-6">
          {activeTab === "all" && (
            <div>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCategoryFilter("all")}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    categoryFilter === "all"
                      ? "bg-slate-900 text-white"
                      : "border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  All Categories
                </button>
                {TOOL_CATEGORIES.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setCategoryFilter(c.value)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      categoryFilter === c.value
                        ? "bg-slate-900 text-white"
                        : "border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              {allTools === undefined ? (
                <p className="text-sm text-slate-500">Loading tools...</p>
              ) : allTools.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
                  No tools match this filter.
                </p>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {allTools.map((tool) => (
                    <div
                      key={tool._id}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-semibold text-slate-900">
                            {tool.name}
                          </h3>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                              tool.availability === "available"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {tool.availability === "available"
                              ? "Available"
                              : "Borrowed"}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                            {CATEGORY_LABELS[tool.category]}
                          </span>
                          <span>·</span>
                          <span>{CONDITION_LABELS[tool.condition]}</span>
                        </div>
                        <p className="mt-2.5 text-sm text-slate-600">
                          {tool.description}
                        </p>
                      </div>

                      <div className="mt-4 border-t border-slate-100 pt-3">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span>Lender: {tool.ownerName}</span>
                          {tool.ownerIsTrustedLender && (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                              <Award className="h-3.5 w-3.5" />
                              Trusted Lender
                            </span>
                          )}
                        </div>
                        {!tool.isOwnTool && (
                          <button
                            type="button"
                            onClick={() =>
                              setBorrowingTool({
                                _id: tool._id,
                                name: tool.name,
                              })
                            }
                            className="mt-3 w-full rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                          >
                            Request to Borrow
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === "my_listings" && (
            <div className="space-y-3">
              {myListings === undefined ? (
                <p className="text-sm text-slate-500">Loading your tools...</p>
              ) : myListings.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
                  <p className="text-sm text-slate-600">
                    You haven&apos;t listed any tools yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(true)}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
                  >
                    <Plus className="h-4 w-4" />
                    List Your First Tool
                  </button>
                </div>
              ) : (
                myListings.map((tool) => (
                  <div
                    key={tool._id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-semibold text-slate-900">
                          {tool.name}
                        </h3>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                          {CATEGORY_LABELS[tool.category]}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                            tool.availability === "available"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {tool.availability}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-slate-600">
                        {tool.description}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingTool(tool)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          runAction(() => removeTool({ toolId: tool._id }))
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === "my_requests" && (
            <div className="space-y-3">
              {myRequests === undefined ? (
                <p className="text-sm text-slate-500">Loading requests...</p>
              ) : myRequests.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
                  You haven&apos;t requested to borrow any tools yet.
                </p>
              ) : (
                myRequests.map((req) => {
                  const badge = LOAN_STATUS_STYLES[req.status];
                  return (
                    <div
                      key={req._id}
                      className="rounded-xl border border-slate-200 bg-white p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="font-semibold text-slate-900">
                            {req.toolName}
                          </h3>
                          <p className="text-xs text-slate-500">
                            Lender: {req.ownerName}
                            {req.ownerIsTrustedLender ? " · Trusted Lender" : ""}{" "}
                            · {req.startDate} to {req.endDate}
                          </p>
                          {req.note && (
                            <p className="mt-1 text-xs text-slate-600">
                              Note: {req.note}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                          {req.status === "pending" && (
                            <button
                              type="button"
                              onClick={() =>
                                runAction(() =>
                                  cancelRequest({ requestId: req._id })
                                )
                              }
                              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </div>
                      <AutomationActivityBadge events={req.automationEvents} />
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === "incoming" && (
            <div className="space-y-3">
              {incomingRequests === undefined ? (
                <p className="text-sm text-slate-500">
                  Loading incoming requests...
                </p>
              ) : incomingRequests.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
                  No borrow requests on your tools yet.
                </p>
              ) : (
                incomingRequests.map((req) => {
                  const badge = LOAN_STATUS_STYLES[req.status];
                  return (
                    <div
                      key={req._id}
                      className="rounded-xl border border-slate-200 bg-white p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="font-semibold text-slate-900">
                            {req.toolName}
                          </h3>
                          <p className="text-xs text-slate-500">
                            Borrower: {req.borrowerName} · {req.startDate} to{" "}
                            {req.endDate}
                          </p>
                          {req.note && (
                            <p className="mt-1 text-xs text-slate-600">
                              Note: {req.note}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                          {req.status === "pending" && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  runAction(() =>
                                    approveRequest({ requestId: req._id })
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                              >
                                <Check className="h-3.5 w-3.5" />
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  runAction(() =>
                                    declineRequest({ requestId: req._id })
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                              >
                                <X className="h-3.5 w-3.5" />
                                Decline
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
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Mark Returned
                            </button>
                          )}
                        </div>
                      </div>
                      <AutomationActivityBadge events={req.automationEvents} />
                    </div>
                  );
                })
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
