"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { Award, Trash2 } from "lucide-react";
import type { Id } from "@convex/_generated/dataModel";
import { CATEGORY_LABELS, LOAN_STATUS_STYLES } from "@/lib/constants";
import { getErrorMessage } from "@/lib/dashboard-helpers";
import { AutomationActivityBadge } from "./AutomationActivityBadge";
import { useToast } from "./Toast";

export function AdminPanel() {
  const allLoans = useQuery(api.requests.listAllAdmin);
  const allTools = useQuery(api.tools.listAuthenticated, {});
  const allUsers = useQuery(api.users.listUsersAdmin);

  const setTrustedLender = useMutation(api.users.setTrustedLender);
  const removeTool = useMutation(api.tools.remove);
  const toast = useToast();

  async function toggleTrusted(user: {
    _id: Id<"users">;
    name: string;
    isTrustedLender: boolean;
  }) {
    try {
      await setTrustedLender({
        userId: user._id,
        isTrustedLender: !user.isTrustedLender,
      });
      toast.success(
        user.isTrustedLender
          ? user.name + " is no longer a Trusted Lender"
          : user.name + " is now a Trusted Lender"
      );
    } catch (err) {
      toast.error("Couldn't update Trusted Lender: " + getErrorMessage(err, "please try again"));
    }
  }

  async function moderateRemove(tool: { _id: Id<"tools">; name: string }) {
    try {
      await removeTool({ toolId: tool._id });
      toast.success('Listing “' + tool.name + '” was removed');
    } catch (err) {
      toast.error("Couldn't remove listing: " + getErrorMessage(err, "please try again"));
    }
  }

  return (
    <div className="space-y-10">
      <section>
        <h2 className="section-title">
          Trusted Lender Management
        </h2>
        <p className="text-sm text-muted">
          Mark reliable neighbors as Trusted Lenders. Enforced server-side via
          Convex admin RBAC.
        </p>
        <div className="panel mt-4 divide-y divide-line">
          {allUsers === undefined ? (
            <p className="p-5 text-sm text-muted">Loading users...</p>
          ) : allUsers.length === 0 ? (
            <p className="p-5 text-sm text-muted">No users yet.</p>
          ) : (
            allUsers.map((u) => (
              <div
                key={u._id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-ink">
                    {u.name}
                  </span>
                  <span className="rounded-full bg-surface-strong px-2.5 py-0.5 text-xs text-muted capitalize">
                    {u.role}
                  </span>
                  {u.isTrustedLender && (
                    <span className="status status-available">
                      <Award className="h-3 w-3" />
                      Trusted Lender
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void toggleTrusted(u)}
                  className="btn-secondary"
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
        <h2 className="section-title">
          All Listings (Moderation)
        </h2>
        <div className="panel mt-4 divide-y divide-line">
          {allTools === undefined ? (
            <p className="p-5 text-sm text-muted">Loading listings...</p>
          ) : allTools.length === 0 ? (
            <p className="p-5 text-sm text-muted">No listings.</p>
          ) : (
            allTools.map((tool) => (
              <div
                key={tool._id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
              >
                <div>
                  <p className="text-sm font-semibold text-ink">
                    {tool.name}{" "}
                    <span className="text-xs font-normal text-muted">
                      ({CATEGORY_LABELS[tool.category]})
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    Owner: {tool.ownerName} · Status: {tool.availability}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void moderateRemove(tool)}
                  className="btn-danger"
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
        <h2 className="section-title">
          All Platform Loans
        </h2>
        <div className="mt-3 space-y-3">
          {allLoans === undefined ? (
            <p className="text-sm text-muted">Loading loans...</p>
          ) : allLoans.length === 0 ? (
            <p className="empty-state">
              No loans recorded yet.
            </p>
          ) : (
            allLoans.map((loan) => {
              const badge = LOAN_STATUS_STYLES[loan.status];
              return (
                <div
                  key={loan._id}
                  className="panel p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-ink">
                        {loan.toolName}
                      </p>
                      <p className="mt-1 text-xs text-muted">
                        Lender: {loan.ownerName} · Borrower: {loan.borrowerName}{" "}
                        · {loan.startDate} to {loan.endDate}
                      </p>
                    </div>
                    <span
                      className={`status ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                  <AutomationActivityBadge loan={loan} events={loan.automationEvents} />
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
