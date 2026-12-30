const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates that a string is a real calendar date in YYYY-MM-DD format.
 */
export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) {
    return false;
  }
  const [yearStr, monthStr, dayStr] = value.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Validates a borrow date range: both dates must be valid YYYY-MM-DD
 * and startDate must be <= endDate.
 */
export function validateDateRange(startDate: string, endDate: string): void {
  if (!isValidIsoDate(startDate)) {
    throw new Error("Invalid startDate: expected YYYY-MM-DD");
  }
  if (!isValidIsoDate(endDate)) {
    throw new Error("Invalid endDate: expected YYYY-MM-DD");
  }
  if (startDate > endDate) {
    throw new Error("Invalid date range: startDate must be on or before endDate");
  }
}

/**
 * Returns true if two inclusive ISO date ranges [aStart, aEnd] and [bStart, bEnd] overlap.
 */
export function dateRangesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string
): boolean {
  return aStart <= bEnd && aEnd >= bStart;
}

/**
 * Returns today's UTC date as YYYY-MM-DD.
 */
export function getTodayIsoDate(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/**
 * Calculates how many whole days past dueDate todayIso is.
 * Returns 0 if not yet overdue.
 */
export function calculateDaysOverdue(dueDate: string, todayIso: string): number {
  if (dueDate >= todayIso) {
    return 0;
  }
  const dueMs = Date.parse(`${dueDate}T00:00:00.000Z`);
  const todayMs = Date.parse(`${todayIso}T00:00:00.000Z`);
  return Math.max(0, Math.floor((todayMs - dueMs) / 86_400_000));
}
