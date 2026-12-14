import type {
  LoanStatus,
  ToolCategory,
  ToolCondition,
} from "@convex/lib/constants";

export const CATEGORY_OPTIONS: Array<{
  value: ToolCategory;
  label: string;
}> = [
  { value: "power_tools", label: "Power Tools" },
  { value: "garden", label: "Garden" },
  { value: "kitchen", label: "Kitchen" },
  { value: "camping", label: "Camping" },
  { value: "automotive", label: "Automotive" },
  { value: "home_repair", label: "Home Repair" },
  { value: "other", label: "Other" },
];

export const CATEGORY_LABELS: Record<ToolCategory, string> = {
  power_tools: "Power Tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  automotive: "Automotive",
  home_repair: "Home Repair",
  other: "Other",
};

export const CONDITION_OPTIONS: Array<{
  value: ToolCondition;
  label: string;
  hint: string;
}> = [
  { value: "like_new", label: "Like New", hint: "Barely used, looks and works new" },
  { value: "good", label: "Good", hint: "Normal wear, fully functional" },
  { value: "fair", label: "Fair", hint: "Well-used, works reliably" },
];

export const CONDITION_LABELS: Record<ToolCondition, string> = {
  like_new: "Like New",
  good: "Good",
  fair: "Fair",
};

export const LOAN_STATUS_META: Record<
  LoanStatus,
  { label: string; tone: "neutral" | "amber" | "green" | "red" | "slate" }
> = {
  pending: { label: "Pending", tone: "amber" },
  approved: { label: "Approved", tone: "green" },
  declined: { label: "Declined", tone: "red" },
  returned: { label: "Returned", tone: "slate" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};
