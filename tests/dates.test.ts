import { describe, expect, it } from "vitest";
import {
  calculateDaysOverdue,
  dateRangesOverlap,
  isValidIsoDate,
  validateDateRange,
} from "../convex/lib/dates";

describe("Date validation and overlap helpers", () => {
  it("validates ISO YYYY-MM-DD calendar dates", () => {
    expect(isValidIsoDate("2026-12-30")).toBe(true);
    expect(isValidIsoDate("2024-02-29")).toBe(true);
    expect(isValidIsoDate("2026-02-29")).toBe(false);
    expect(isValidIsoDate("2026-13-01")).toBe(false);
    expect(isValidIsoDate("12/30/2026")).toBe(false);
  });

  it("rejects reversed date ranges", () => {
    expect(() => validateDateRange("2026-12-10", "2026-12-12")).not.toThrow();
    expect(() => validateDateRange("2026-12-10", "2026-12-10")).not.toThrow();
    expect(() => validateDateRange("2026-12-12", "2026-12-10")).toThrow(
      /startDate must be on or before endDate/
    );
  });

  it("detects overlapping inclusive date ranges", () => {
    expect(dateRangesOverlap("2026-05-01", "2026-05-03", "2026-05-04", "2026-05-06")).toBe(false);
    expect(dateRangesOverlap("2026-05-01", "2026-05-03", "2026-05-03", "2026-05-06")).toBe(true);
    expect(dateRangesOverlap("2026-05-02", "2026-05-05", "2026-05-01", "2026-05-03")).toBe(true);
    expect(dateRangesOverlap("2026-05-01", "2026-05-10", "2026-05-03", "2026-05-04")).toBe(true);
  });

  it("calculates whole days overdue accurately", () => {
    expect(calculateDaysOverdue("2026-12-30", "2026-12-30")).toBe(0);
    expect(calculateDaysOverdue("2026-12-31", "2026-12-30")).toBe(0);
    expect(calculateDaysOverdue("2026-12-27", "2026-12-30")).toBe(3);
  });
});
