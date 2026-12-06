import type { BadgeTone } from "@/components/ui/Badge";
import type { components } from "@/types/admin-api";

export type AdminBooking = components["schemas"]["AdminBooking"];

const SETTLED = new Set(["success", "partially_refunded", "refunded"]);

export function isPaid(b: Pick<AdminBooking, "payments">): boolean {
  return b.payments.some((p) => SETTLED.has(p.status));
}

export function latestPayment(b: Pick<AdminBooking, "payments">) {
  return [...b.payments].sort((a, c) => new Date(c.created_at).getTime() - new Date(a.created_at).getTime())[0] ?? null;
}

const CANCELLED_BY: Record<string, string> = { booker: "by booker", host: "by host", admin: "by team", system: "unpaid, timed out" };

/**
 * The one wording of a booking's state, used by the list and the booking page alike: what is
 * happening and who has to act, not just the database status.
 */
export function bookingState(
  b: Pick<AdminBooking, "status" | "pricing_status" | "payments" | "check_in" | "cancelled_by_role" | "hold_expired_at">
): { label: string; tone: BadgeTone; hint?: string } {
  const paid = isPaid(b);
  switch (b.status) {
    case "requested":
      if (b.pricing_status === "awaiting_quote") return { label: "Price requested", tone: "warning", hint: "Host to send a price" };
      if (b.pricing_status === "quoted" && !paid) return { label: "Price sent", tone: "info", hint: "Booker to pay" };
      if (!paid) return { label: "Unpaid", tone: "neutral", hint: "Booker to pay" };
      return { label: "Waiting for host", tone: "warning", hint: "Host to accept or decline" };
    case "confirmed":
      if (b.check_in) return { label: "Checked in", tone: "success" };
      if (!paid) return { label: "Confirmed, unpaid", tone: "warning", hint: "Booker to pay" };
      return { label: "Confirmed", tone: "success" };
    case "completed":
      return { label: "Completed", tone: "neutral" };
    case "rejected":
      return { label: "Declined", tone: "danger" };
    case "cancelled": {
      const by = b.hold_expired_at ? "system" : b.cancelled_by_role;
      return { label: "Cancelled", tone: "danger", hint: by ? CANCELLED_BY[by] : undefined };
    }
    default:
      return { label: b.status, tone: "neutral" };
  }
}

/** "Mon 3 Mar 2027" and "9:00 am – 6:00 pm" (in the listing's time zone). */
export function slotLines(startAt: string, endAt: string, timeZone?: string): { day: string; time: string } {
  const tz = timeZone || "Asia/Kolkata";
  const start = new Date(startAt);
  const end = new Date(endAt);
  const day = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: tz })
    .format(start)
    .replace(/, (\d{4})$/, " $1");
  const t = (d: Date) =>
    new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: tz }).format(d).toLowerCase().replace(/\s/g, " ");
  const sameDay =
    new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(start) === new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(end);
  const endText = sameDay ? t(end) : `${new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: tz }).format(end)}, ${t(end)}`;
  return { day, time: `${t(start)} – ${endText}` };
}

export const CHECK_IN_METHOD: Record<string, string> = { qr: "scanned the pass", code: "typed the booking code", manual: "by hand" };
