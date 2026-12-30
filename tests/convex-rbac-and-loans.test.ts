import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "../convex/schema";
import { api } from "../convex/_generated/api";

const modules = import.meta.glob("../convex/**/*.*s");

function createTestHarness() {
  return convexTest(schema, modules);
}

describe("Convex Public Data Minimization, RBAC & Loan Lifecycle", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-30T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("public listPublicAvailable returns ONLY {_id, name, category} for available tools", async () => {
    const t = createTestHarness();
    const alice = t.withIdentity({
      subject: "user_alice",
      name: "Alice Neighbor",
      email: "alice@example.com",
    });
    const bob = t.withIdentity({
      subject: "user_bob",
      name: "Bob Neighbor",
      email: "bob@example.com",
    });

    await alice.mutation(api.users.syncCurrentUser, {});
    await bob.mutation(api.users.syncCurrentUser, {});

    const drillId = await alice.mutation(api.tools.create, {
      name: "DeWalt 20V Drill",
      category: "power_tools",
      condition: "like_new",
      description: "Private lender note and pickup instructions",
    });
    await alice.mutation(api.tools.create, {
      name: "Camp Stove",
      category: "camping",
      condition: "good",
      description: "Two-burner propane stove",
    });

    const reqId = await bob.mutation(api.requests.create, {
      toolId: drillId,
      startDate: "2026-12-30",
      endDate: "2026-12-31",
    });
    await alice.mutation(api.requests.approve, { requestId: reqId });

    const publicTools = await t.query(api.tools.listPublicAvailable, {});
    expect(publicTools).toHaveLength(1);
    expect(publicTools[0].name).toBe("Camp Stove");
    expect(publicTools[0].category).toBe("camping");
    expect(Object.keys(publicTools[0]).sort()).toEqual(["_id", "category", "name"]);
  });

  it("rejects unauthenticated access to all protected queries & mutations", async () => {
    const t = createTestHarness();
    await expect(t.query(api.tools.listAuthenticated, {})).rejects.toThrow(/Unauthenticated/);
    await expect(
      t.mutation(api.tools.create, {
        name: "Saw",
        category: "power_tools",
        condition: "good",
        description: "Circular saw",
      })
    ).rejects.toThrow(/Unauthenticated/);
    await expect(t.query(api.requests.listAllAdmin, {})).rejects.toThrow(/Unauthenticated/);
  });

  it("enforces full RBAC matrix, admin demotion on missing JWT claim, and active-loan delete block", async () => {
    const t = createTestHarness();
    const alice = t.withIdentity({
      subject: "user_alice",
      name: "Alice",
      email: "alice@example.com",
    });
    const bob = t.withIdentity({
      subject: "user_bob",
      name: "Bob",
      email: "bob@example.com",
    });
    const admin = t.withIdentity({
      subject: "user_admin",
      name: "Admin Carol",
      email: "admin@example.com",
      role: "admin",
    } as Record<string, string>);

    const aliceId = await alice.mutation(api.users.syncCurrentUser, {});
    await bob.mutation(api.users.syncCurrentUser, {});
    await admin.mutation(api.users.syncCurrentUser, {});

    const aliceProfile = await alice.query(api.users.getCurrentUser, {});
    const adminProfile = await admin.query(api.users.getCurrentUser, {});
    expect(aliceProfile?.role).toBe("user");
    expect(adminProfile?.role).toBe("admin");

    const toolId = await alice.mutation(api.tools.create, {
      name: "Pressure Washer",
      category: "garden",
      condition: "good",
      description: "Electric 2000 PSI washer",
    });

    await expect(
      bob.mutation(api.tools.update, {
        toolId,
        name: "Hacked Name",
        category: "garden",
        condition: "fair",
        description: "Unauthorized edit attempt",
      })
    ).rejects.toThrow(/Forbidden/);
    await expect(bob.mutation(api.tools.remove, { toolId })).rejects.toThrow(/Forbidden/);

    await expect(alice.query(api.requests.listAllAdmin, {})).rejects.toThrow(/Forbidden/);
    await expect(bob.query(api.users.listUsersAdmin, {})).rejects.toThrow(/Forbidden/);
    await expect(
      bob.mutation(api.users.setTrustedLender, {
        userId: aliceId,
        isTrustedLender: true,
      })
    ).rejects.toThrow(/Forbidden/);

    const reqId = await bob.mutation(api.requests.create, {
      toolId,
      startDate: "2027-01-05",
      endDate: "2027-01-07",
    });
    await expect(bob.mutation(api.requests.approve, { requestId: reqId })).rejects.toThrow(/Forbidden/);
    await expect(bob.mutation(api.requests.decline, { requestId: reqId })).rejects.toThrow(/Forbidden/);
    await expect(alice.mutation(api.requests.cancel, { requestId: reqId })).rejects.toThrow(/Forbidden/);

    await admin.mutation(api.users.setTrustedLender, {
      userId: aliceId,
      isTrustedLender: true,
    });
    const toolsForBob = await bob.query(api.tools.listAuthenticated, {});
    expect(toolsForBob[0].ownerIsTrustedLender).toBe(true);
    expect("ownerEmail" in toolsForBob[0]).toBe(false);

    const allLoans = await admin.query(api.requests.listAllAdmin, {});
    expect(allLoans).toHaveLength(1);

    // Approve loan: even admin cannot delete a tool while an approved loan is active (L6)
    await alice.mutation(api.requests.approve, { requestId: reqId });
    await expect(admin.mutation(api.tools.remove, { toolId })).rejects.toThrow(
      /active approved loan/
    );

    // Once returned, admin can remove the listing
    await alice.mutation(api.requests.markReturned, { requestId: reqId });
    const removed = await admin.mutation(api.tools.remove, { toolId });
    expect(removed.deleted).toBe(true);

    // M5: Removing admin role from Clerk JWT demotes user back to "user" on next sync
    const demotedAdmin = t.withIdentity({
      subject: "user_admin",
      name: "Admin Carol",
      email: "admin@example.com",
    });
    await demotedAdmin.mutation(api.users.syncCurrentUser, {});
    const demotedProfile = await demotedAdmin.query(api.users.getCurrentUser, {});
    expect(demotedProfile?.role).toBe("user");
    await expect(demotedAdmin.query(api.requests.listAllAdmin, {})).rejects.toThrow(/Forbidden/);
  });

  it("enforces complete loan lifecycle rules (no past dates, no duplicate pending, no self-borrow, no overlaps)", async () => {
    const t = createTestHarness();
    const alice = t.withIdentity({
      subject: "user_alice",
      name: "Alice",
      email: "alice@example.com",
    });
    const bob = t.withIdentity({
      subject: "user_bob",
      name: "Bob",
      email: "bob@example.com",
    });
    const dave = t.withIdentity({
      subject: "user_dave",
      name: "Dave",
      email: "dave@example.com",
    });

    await alice.mutation(api.users.syncCurrentUser, {});
    await bob.mutation(api.users.syncCurrentUser, {});
    await dave.mutation(api.users.syncCurrentUser, {});

    const toolId = await alice.mutation(api.tools.create, {
      name: "Stand Mixer",
      category: "kitchen",
      condition: "like_new",
      description: "KitchenAid 5-quart stand mixer",
    });

    // Cannot borrow in the past (L5)
    await expect(
      bob.mutation(api.requests.create, {
        toolId,
        startDate: "2026-12-20",
        endDate: "2026-12-25",
      })
    ).rejects.toThrow(/in the past/);

    // Cannot borrow own tool
    await expect(
      alice.mutation(api.requests.create, {
        toolId,
        startDate: "2027-02-01",
        endDate: "2027-02-03",
      })
    ).rejects.toThrow(/Cannot borrow your own tool/);

    // Invalid date range rejected
    await expect(
      bob.mutation(api.requests.create, {
        toolId,
        startDate: "2027-02-10",
        endDate: "2027-02-05",
      })
    ).rejects.toThrow(/startDate must be on or before endDate/);

    // Bob requests; duplicate pending request on same tool by same borrower rejected (L5)
    const bobReq = await bob.mutation(api.requests.create, {
      toolId,
      startDate: "2027-02-01",
      endDate: "2027-02-05",
    });
    await expect(
      bob.mutation(api.requests.create, {
        toolId,
        startDate: "2027-02-10",
        endDate: "2027-02-12",
      })
    ).rejects.toThrow(/already have a pending request/);

    await alice.mutation(api.requests.approve, { requestId: bobReq });

    // Dave cannot request overlapping dates
    await expect(
      dave.mutation(api.requests.create, {
        toolId,
        startDate: "2027-02-04",
        endDate: "2027-02-08",
      })
    ).rejects.toThrow(/overlapping dates/);

    // Owner cannot delete tool while an approved loan is active
    await expect(alice.mutation(api.tools.remove, { toolId })).rejects.toThrow(
      /active approved loan/
    );

    const daveReq = await dave.mutation(api.requests.create, {
      toolId,
      startDate: "2027-02-10",
      endDate: "2027-02-12",
    });
    await alice.mutation(api.requests.decline, { requestId: daveReq });

    await alice.mutation(api.requests.markReturned, { requestId: bobReq });
    const publicAvailable = await t.query(api.tools.listPublicAvailable, {});
    expect(publicAvailable).toHaveLength(1);
    expect(publicAvailable[0].name).toBe("Stand Mixer");
  });
});
