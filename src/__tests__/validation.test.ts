import { describe, expect, it } from "vitest";
import {
  datesOverlap,
  daysBetweenIsoDates,
  isValidIsoDate,
  sanitizeText,
  validateDateRange,
  validateToolInput,
} from "@convex/lib/validation";

describe("domain validation helpers", () => {
  it("validates real calendar ISO dates and rejects invalid ones", () => {
    expect(isValidIsoDate("2026-05-15")).toBe(true);
    expect(isValidIsoDate("2024-02-29")).toBe(true); // leap year
    expect(isValidIsoDate("2026-02-29")).toBe(false); // non-leap year
    expect(isValidIsoDate("2026-13-01")).toBe(false);
    expect(isValidIsoDate("05/15/2026")).toBe(false);
  });

  it("validates borrow date ranges", () => {
    const today = "2026-06-10";
    expect(validateDateRange("2026-06-10", "2026-06-12", today)).toEqual({
      ok: true,
    });
    expect(validateDateRange("2026-06-09", "2026-06-12", today).ok).toBe(false);
    expect(validateDateRange("2026-06-15", "2026-06-12", today).ok).toBe(false);
    expect(validateDateRange("2026-06-10", "2026-10-10", today).ok).toBe(false);
  });

  it("detects inclusive date range overlaps", () => {
    expect(
      datesOverlap("2026-06-10", "2026-06-12", "2026-06-12", "2026-06-15")
    ).toBe(true);
    expect(
      datesOverlap("2026-06-10", "2026-06-12", "2026-06-13", "2026-06-15")
    ).toBe(false);
    expect(
      datesOverlap("2026-06-10", "2026-06-20", "2026-06-12", "2026-06-14")
    ).toBe(true);
  });

  it("computes days between ISO dates", () => {
    expect(daysBetweenIsoDates("2026-06-10", "2026-06-12")).toBe(2);
    expect(daysBetweenIsoDates("2026-06-10", "2026-06-10")).toBe(0);
  });

  it("sanitizes and validates tool inputs", () => {
    expect(sanitizeText("  Cordless   Drill \n ", 50)).toBe("Cordless Drill");
    expect(
      validateToolInput({ name: "A", description: "Valid description" }).ok
    ).toBe(false);
    expect(
      validateToolInput({ name: "Hammer", description: "Hi" }).ok
    ).toBe(false);
    expect(
      validateToolInput({
        name: "  Cordless   Drill ",
        description: "  Comes with charger  ",
      })
    ).toEqual({
      ok: true,
      name: "Cordless Drill",
      description: "Comes with charger",
    });
  });
});
