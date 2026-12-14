const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export const MAX_TOOL_NAME_LEN = 80;
export const MAX_TOOL_DESC_LEN = 400;
export const MAX_LOAN_NOTE_LEN = 240;
export const MAX_LOAN_DAYS = 60;

export function sanitizeText(value: string, maxLength: number): string {
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

export function isValidIsoDate(dateStr: string): boolean {
  const match = ISO_DATE_RE.exec(dateStr);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

export function todayIsoDate(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function daysBetweenIsoDates(earlierIso: string, laterIso: string): number {
  const start = Date.parse(`${earlierIso}T00:00:00Z`);
  const end = Date.parse(`${laterIso}T00:00:00Z`);
  return Math.round((end - start) / (24 * 60 * 60 * 1000));
}

export function validateDateRange(
  startDate: string,
  endDate: string,
  todayIso: string = todayIsoDate()
): { ok: true } | { ok: false; error: string } {
  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
    return { ok: false, error: "Dates must use valid YYYY-MM-DD format." };
  }
  if (startDate < todayIso) {
    return { ok: false, error: "Start date cannot be in the past." };
  }
  if (endDate < startDate) {
    return { ok: false, error: "Return date must be on or after the start date." };
  }
  const durationDays = daysBetweenIsoDates(startDate, endDate) + 1;
  if (durationDays > MAX_LOAN_DAYS) {
    return {
      ok: false,
      error: `Loan duration cannot exceed ${MAX_LOAN_DAYS} days.`,
    };
  }
  return { ok: true };
}

export function datesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string
): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

export function validateToolInput(input: {
  name: string;
  description: string;
}): { ok: true; name: string; description: string } | { ok: false; error: string } {
  const name = sanitizeText(input.name, MAX_TOOL_NAME_LEN);
  const description = sanitizeText(input.description, MAX_TOOL_DESC_LEN);

  if (name.length < 2) {
    return { ok: false, error: "Tool name must be at least 2 characters." };
  }
  if (description.length < 5) {
    return {
      ok: false,
      error: "Please provide a short description (at least 5 characters).",
    };
  }
  return { ok: true, name, description };
}
