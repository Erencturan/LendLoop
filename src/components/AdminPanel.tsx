"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { Award, Trash2 } from "lucide-react";
import { CATEGORY_LABELS, LOAN_STATUS_STYLES } from "@/lib/constants";
import { AutomationActivityBadge } from "./AutomationActivityBadge";

export function AdminPanel() {
  const allLoans = useQuery(api.requests.listAllAdmin);
  const allTools = useQuery(api.tools.listAuthenticated, {});
  const allUsers = useQuery(api.users.listUsersAdmin);

  const setTrustedLender = useMutation(api.users.setTrustedLender);
  const removeTool = useMutation(api.tools.remove);

  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-base font-semibold text-slate-900">
          Trusted Lender Management
        </h2>
        <p className="text-xs text-slate-500">
          Mark reliable neighbors as Trusted Lenders. Enforced server-side via
          Convex admin RBAC.
        </p>
        <div className="mt-3 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {allUsers === undefined ? (
            <p className="p-4 text-sm text-slate-500">Loading users...</p>
          ) : allUsers.length === 0 ? (
            <p className="p-4 text-sm text-slate-500">No users yet.</p>
          ) : (
            allUsers.map((u) => (
              <div
                key={u._id}
                className="flex items-center justify-between px-4 py-3"
              >
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-slate-900">
                    {u.name}
                  </span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">
                    {u.role}
                  </span>
                  {u.isTrustedLender && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
                      <Award className="h-3 w-3" />
                      Trusted Lender
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setTrustedLender({
                      userId: u._id,
                      isTrustedLender: !u.isTrustedLender,
                    })
                  }
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {u.isTrustedLender
                    ? "Revoke Trusted"
                    : "Mark Trusted Lender"}
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      <section>
        <h2 className="text-base font-semibold text-slate-900">
          All Listings (Moderation)
        </h2>
        <div className="mt-3 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {allTools === undefined ? (
            <p className="p-4 text-sm text-slate-500">Loading listings...</p>
          ) : allTools.length === 0 ? (
            <p className="p-4 text-sm text-slate-500">No listings.</p>
          ) : (
            allTools.map((tool) => (
              <div
                key={tool._id}
                className="flex items-center justify-between px-4 py-3"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    {tool.name}{" "}
                    <span className="text-xs font-normal text-slate-500">
                      ({CATEGORY_LABELS[tool.category]})
                    </span>
                  </p>
                  <p className="text-xs text-slate-500">
                    Owner: {tool.ownerName} · Status: {tool.availability}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => removeTool({ toolId: tool._id })}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      <section>
        <h2 className="text-base font-semibold text-slate-900">
          All Platform Loans
        </h2>
        <div className="mt-3 space-y-3">
          {allLoans === undefined ? (
            <p className="text-sm text-slate-500">Loading loans...</p>
          ) : allLoans.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
              No loans recorded yet.
            </p>
          ) : (
            allLoans.map((loan) => {
              const badge = LOAN_STATUS_STYLES[loan.status];
              return (
                <div
                  key={loan._id}
                  className="rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-slate-900">
                        {loan.toolName}
                      </p>
                      <p className="text-xs text-slate-500">
                        Lender: {loan.ownerName} · Borrower: {loan.borrowerName}{" "}
                        · {loan.startDate} to {loan.endDate}
                      </p>
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                  <AutomationActivityBadge events={loan.automationEvents} />
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
