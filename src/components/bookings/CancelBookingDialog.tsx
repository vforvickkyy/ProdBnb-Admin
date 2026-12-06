"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { INPUT_CLASS } from "@/components/ui/Field";
import { extractErrorMessage } from "@/components/ui/ErrorState";
import { adminApi, unwrap } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";

type Refund = "none" | "full" | "partial";

const REASONS = ["Venue unavailable", "Booker asked to cancel", "Host asked to cancel", "Payment problem", "Duplicate booking", "Safety or policy concern"];

/**
 * Cancel from the team: a reason is required (kept on the booking and in the audit log), the refund
 * is a choice (none, the whole remaining amount, or part of it), and the team chooses who is told.
 */
export function CancelBookingDialog({
  bookingId,
  bookingCode,
  refundable,
  currency,
  canRefund,
  open,
  onOpenChange,
  onDone,
}: {
  bookingId: string;
  bookingCode: string;
  /** Money that can still be refunded (null = nothing was paid). */
  refundable: number | null;
  currency: string;
  canRefund: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState("");
  const [refund, setRefund] = useState<Refund>("none");
  const [amount, setAmount] = useState("");
  const [notifyBooker, setNotifyBooker] = useState(true);
  const [notifyHost, setNotifyHost] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setReason("");
      setRefund(refundable && canRefund ? "full" : "none");
      setAmount("");
      setNotifyBooker(true);
      setNotifyHost(true);
    }
  }, [open, refundable, canRefund]);

  const amountMinor = Math.round(Number(amount) * 100);
  const amountOk = refund !== "partial" || (Number.isFinite(amountMinor) && amountMinor > 0 && refundable !== null && amountMinor <= refundable);
  const valid = reason.trim().length >= 3 && amountOk;

  async function submit() {
    setBusy(true);
    try {
      const r = await adminApi
        .POST("/bookings/{id}/cancellation", {
          params: { path: { id: bookingId } },
          body: {
            reason: reason.trim(),
            refund,
            refund_amount_minor_units: refund === "partial" ? amountMinor : undefined,
            notify: { booker: notifyBooker, host: notifyHost },
          },
        })
        .then(unwrap);
      if (r.refund_error) toast.warning(`Booking cancelled, but the refund didn't go through: ${r.refund_error} Retry it from the payment.`);
      else toast.success(refund === "none" ? "Booking cancelled." : "Booking cancelled and refund started.");
      onDone();
      onOpenChange(false);
    } catch (e) {
      toast.error(extractErrorMessage(e, "Couldn't cancel this booking."));
    } finally {
      setBusy(false);
    }
  }

  const refundChoices: { value: Refund; label: string; hint: string; disabled?: boolean }[] = [
    { value: "none", label: "No refund", hint: refundable ? "Keep the payment. You can still refund later from the payment." : "Nothing was paid." },
    {
      value: "full",
      label: "Full refund",
      hint: refundable ? `${formatMoney(refundable, currency)} back to the booker.` : "Nothing to refund.",
      disabled: !refundable || !canRefund,
    },
    { value: "partial", label: "Part refund", hint: "Choose the amount.", disabled: !refundable || !canRefund },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={`Cancel ${bookingCode}`} description="The slot is freed straight away and the booking pass stops working." wide>
      <div className="space-y-5">
        <div>
          <label htmlFor="cancel-reason" className="mb-1.5 block text-[13px] font-medium text-slate-700">
            Reason <span className="text-red-600">*</span>
          </label>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {REASONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setReason(r)}
                className={cn("rounded-full border px-2.5 py-1 text-xs", reason === r ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-600 hover:border-slate-300")}
              >
                {r}
              </button>
            ))}
          </div>
          <textarea
            id="cancel-reason"
            rows={2}
            value={reason}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
            placeholder="What happened? Kept on the booking and shown in the audit log."
            className={INPUT_CLASS}
          />
        </div>

        <fieldset>
          <legend className="mb-2 text-[13px] font-medium text-slate-700">Refund</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {refundChoices.map((c) => (
              <label
                key={c.value}
                className={cn(
                  "flex cursor-pointer gap-2 rounded-lg border px-3 py-2",
                  refund === c.value ? "border-accent-500 bg-accent-50/60" : "border-slate-200",
                  c.disabled && "cursor-not-allowed opacity-55"
                )}
              >
                <input type="radio" name="refund" className="mt-1" disabled={c.disabled} checked={refund === c.value} onChange={() => setRefund(c.value)} />
                <span>
                  <span className="block text-sm font-medium text-slate-900">{c.label}</span>
                  <span className="block text-xs text-slate-500">{c.hint}</span>
                </span>
              </label>
            ))}
          </div>
          {!canRefund && refundable ? <p className="mt-2 text-xs text-slate-500">Refunds need the Finance role. Cancel now and ask Finance to refund from the payment.</p> : null}
          {refund === "partial" && (
            <div className="mt-3 max-w-xs">
              <label htmlFor="refund-amount" className="mb-1.5 block text-[13px] font-medium text-slate-700">
                Amount ({currency})
              </label>
              <input
                id="refund-amount"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
                aria-invalid={!amountOk}
                className={INPUT_CLASS}
                placeholder="0.00"
              />
              {refundable !== null && <p className="mt-1 text-xs text-slate-500">Up to {formatMoney(refundable, currency)}.</p>}
            </div>
          )}
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-[13px] font-medium text-slate-700">Tell</legend>
          <div className="flex flex-wrap gap-4 text-sm text-slate-700">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={notifyBooker} onChange={(e) => setNotifyBooker(e.target.checked)} /> The booker
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={notifyHost} onChange={(e) => setNotifyHost(e.target.checked)} /> The host
            </label>
          </div>
          <p className="mt-1 text-xs text-slate-500">By email, text and push, as their settings allow. Untick to cancel quietly (for example, a duplicate).</p>
        </fieldset>

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Keep booking
          </Button>
          <Button variant="danger" disabled={!valid || busy} onClick={submit}>
            {busy ? "Cancelling…" : "Cancel booking"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
