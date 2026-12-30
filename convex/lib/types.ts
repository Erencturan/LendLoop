export type ToolCategory =
  | "power_tools"
  | "garden"
  | "kitchen"
  | "camping"
  | "automotive"
  | "other";

export type ToolCondition = "like_new" | "good" | "fair";

export type ToolAvailability = "available" | "borrowed";

export type LoanStatus =
  | "pending"
  | "approved"
  | "declined"
  | "returned"
  | "cancelled";

export type UserRole = "user" | "admin";

export type AutomationEventType =
  | "request_notification_sent"
  | "overdue_reminder_sent"
  | "automation_failed";
