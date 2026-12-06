import { describe, expect, it } from "vitest";
import { bookingState, slotLines } from "./bookings";

const base = { pricing_status: "priced" as const, payments: [] as { id: string; status: string; amount_minor_units: number; created_at: string }[], check_in: null, cancelled_by_role: null, hold_expired_at: null };
const paid = [{ id: "p", status: "success", amount_minor_units: 1, created_at: "2026-12-01T00:00:00Z" }];

describe("bookingState", () => {
  it("says who has to act", () => {
    expect(bookingState({ ...base, status: "requested", payments: paid }).label).toBe("Waiting for host");
    expect(bookingState({ ...base, status: "requested" }).label).toBe("Unpaid");
    expect(bookingState({ ...base, status: "requested", pricing_status: "awaiting_quote" }).label).toBe("Price requested");
    expect(bookingState({ ...base, status: "requested", pricing_status: "quoted" }).label).toBe("Price sent");
    expect(bookingState({ ...base, status: "confirmed", payments: paid }).label).toBe("Confirmed");
    expect(bookingState({ ...base, status: "confirmed", payments: paid, check_in: { at: "x", method: "qr" } }).label).toBe("Checked in");
    expect(bookingState({ ...base, status: "rejected" }).label).toBe("Declined");
    expect(bookingState({ ...base, status: "cancelled", cancelled_by_role: "admin" })).toMatchObject({ label: "Cancelled", hint: "by team" });
    expect(bookingState({ ...base, status: "cancelled", hold_expired_at: "x" }).hint).toBe("unpaid, timed out");
  });

  it("writes the slot in the listing's time zone", () => {
    const s = slotLines("2027-03-01T03:30:00Z", "2027-03-01T12:30:00Z", "Asia/Kolkata");
    expect(s.day).toMatch(/1 Mar 2027/);
    expect(s.time).toMatch(/^9:00 am – 6:00 pm$/);
  });
});
