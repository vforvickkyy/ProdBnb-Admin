"use client";

import { use, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { toast } from "sonner";
import { ArrowLeft, Copy, Download, Mail, Phone, Send, Share2 } from "lucide-react";
import { CancelBookingDialog } from "@/components/bookings/CancelBookingDialog";
import { SendMessageDialog } from "@/components/bookings/SendMessageDialog";
import { Timeline, TimelineItem } from "@/components/bookings/Timeline";
import { NotificationDeliveryPanel } from "@/components/NotificationDeliveryPanel";
import { Badge, StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, KeyValues } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dialog } from "@/components/ui/Dialog";
import { ErrorState, extractErrorMessage } from "@/components/ui/ErrorState";
import { INPUT_CLASS } from "@/components/ui/Field";
import { Skeleton } from "@/components/ui/Skeleton";
import { Tabs } from "@/components/ui/Tabs";
import { adminApi, downloadAdminFile, fetchAdminFile, unwrap, unwrapPaginated } from "@/lib/api";
import { AdminBooking, bookingState, CHECK_IN_METHOD, slotLines } from "@/lib/bookings";
import { formatDate, formatDateTime, formatMoney, relativeTime } from "@/lib/format";
import { useRouter } from "@/lib/navigation";
import { useAdminMe } from "@/lib/useAdminMe";
import type { components } from "@/types/admin-api";

type Overview = components["schemas"]["AdminBookingOverview"];
type Person = components["schemas"]["BookingPersonCard"];
type AuditLogEntry = components["schemas"]["AuditLogEntry"];
type Tab = "overview" | "messages" | "papers" | "history";
type SimpleAction = "confirm" | "reject" | "complete";

const SIMPLE: Record<SimpleAction, { title: string; description: string; label: string; danger?: boolean; done: string }> = {
  confirm: { title: "Accept on the host's behalf", description: "The booker is told the booking is confirmed and gets their pass.", label: "Accept booking", done: "Booking accepted." },
  reject: {
    title: "Decline on the host's behalf",
    description: "The slot is freed and the booker is told. Refund separately if they paid.",
    label: "Decline booking",
    danger: true,
    done: "Booking declined.",
  },
  complete: { title: "Mark as completed", description: "Use once the shoot has happened.", label: "Mark completed", done: "Booking marked completed." },
};

function PersonPanel({ title, person, role }: { title: string; person: Person | null; role: "booker" | "host" }) {
  if (!person) return <Card title={title}>No {role} on record.</Card>;
  return (
    <Card
      title={title}
      actions={
        <Link href={`/users/${person.id}`} className="text-[13px] text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline">
          Profile
        </Link>
      }
    >
      <p className="text-base font-semibold text-slate-900">{person.name}</p>
      <div className="mt-2 space-y-1 text-sm">
        {person.email ? (
          <a href={`mailto:${person.email}`} className="flex items-center gap-2 break-all text-slate-700 hover:text-slate-900">
            <Mail aria-hidden className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            {person.email}
          </a>
        ) : (
          <p className="text-slate-400">No email</p>
        )}
        {person.phone ? (
          <a href={`tel:${person.phone}`} className="flex items-center gap-2 text-slate-700 hover:text-slate-900">
            <Phone aria-hidden className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            {person.phone}
          </a>
        ) : (
          <p className="text-slate-400">No mobile number</p>
        )}
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-200 pt-3 text-center">
        <div>
          <dt className="text-xs text-slate-500">{role === "booker" ? "Booked" : "Hosted"}</dt>
          <dd className="text-sm font-semibold tabular-nums text-slate-900">{person.bookings}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Completed</dt>
          <dd className="text-sm font-semibold tabular-nums text-slate-900">{person.completed}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Cancelled</dt>
          <dd className="text-sm font-semibold tabular-nums text-slate-900">{person.cancelled}</dd>
        </div>
      </dl>
      <p className="mt-3 text-xs text-slate-500">
        Joined {formatDate(person.joined_at)}
        {person.city ? ` · ${person.city}` : ""}
        {person.status && person.status !== "active" ? ` · ${person.status}` : ""}
      </p>
    </Card>
  );
}

function PassPanel({ bookingId, overview }: { bookingId: string; overview: Overview }) {
  const { pass } = overview;
  const filename = `${pass.booking_code}-pass.pdf`;
  async function share() {
    try {
      const blob = await fetchAdminFile(`/bookings/${bookingId}/pass.pdf`);
      const file = new File([blob], filename, { type: "application/pdf" });
      if (typeof navigator !== "undefined" && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `Booking ${pass.booking_code}` });
      } else {
        await downloadAdminFile(`/bookings/${bookingId}/pass.pdf`, filename);
        toast.message("This browser can't share files, so the PDF was downloaded instead.");
      }
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") toast.error(extractErrorMessage(e, "Couldn't share the pass."));
    }
  }
  return (
    <Card
      title="Booking pass"
      description={pass.valid ? "The booker shows this at the venue; the host scans it to check them in." : "This pass no longer works."}
    >
      <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        <div
          className={`relative w-40 shrink-0 rounded-xl border border-slate-200 bg-white p-2 ${pass.valid ? "" : "opacity-40 grayscale"}`}
          aria-label={`QR code for booking ${pass.booking_code}`}
          role="img"
          // Drawn by the server from the signed pass link (no user input).
          dangerouslySetInnerHTML={pass.qr_svg ? { __html: pass.qr_svg } : undefined}
        />
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <p className="font-mono text-lg font-semibold tracking-wide text-slate-900">{pass.booking_code}</p>
            <p className="text-xs text-slate-500">#{overview.booking_number} · team only</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => downloadAdminFile(`/bookings/${bookingId}/pass.pdf`, filename).catch((e) => toast.error(extractErrorMessage(e, "Download failed.")))}>
              <Download aria-hidden className="h-3.5 w-3.5" /> PDF
            </Button>
            <Button variant="secondary" onClick={share}>
              <Share2 aria-hidden className="h-3.5 w-3.5" /> Share
            </Button>
            {pass.link && (
              <Button
                variant="ghost"
                onClick={() =>
                  navigator.clipboard.writeText(pass.link!).then(
                    () => toast.success("Pass link copied."),
                    () => toast.error("Couldn't copy.")
                  )
                }
              >
                <Copy aria-hidden className="h-3.5 w-3.5" /> Copy link
              </Button>
            )}
          </div>
          {overview.check_in ? (
            <p className="text-sm text-green-700">
              Checked in {formatDateTime(overview.check_in.at)} ({CHECK_IN_METHOD[overview.check_in.method ?? ""] ?? overview.check_in.method}
              {overview.check_in.by ? `, ${overview.check_in.by.name}` : ""})
            </p>
          ) : (
            <p className="text-sm text-slate-500">Not checked in.</p>
          )}
        </div>
      </div>
    </Card>
  );
}

function PapersPanel({ overview, canSend, onChanged }: { overview: Overview; canSend: boolean; onChanged: () => void }) {
  const { papers } = overview;
  const file = (n: string) => `${n.replace(/\//g, "-")}.pdf`;
  async function send(kind: "invoice" | "receipt" | "credit", id: string) {
    try {
      const path = { params: { path: { id } }, body: {} };
      const r =
        kind === "invoice"
          ? await adminApi.POST("/invoices/{id}/send", path).then(unwrap)
          : kind === "receipt"
            ? await adminApi.POST("/receipts/{id}/send", path).then(unwrap)
            : await adminApi.POST("/credit-notes/{id}/send", path).then(unwrap);
      toast.success(`Emailed to ${(r as { to?: string; sent_to?: string }).to ?? (r as { sent_to?: string }).sent_to ?? "the booker"}.`);
      onChanged();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Couldn't send it."));
    }
  }
  const row = (key: string, label: string, number: string, sub: string, pdfPath: string, kind: "invoice" | "receipt" | "credit", id: string) => (
    <li key={key} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-900">
          {label} <span className="font-mono text-slate-700">{number}</span>
        </p>
        <p className="text-xs text-slate-500">{sub}</p>
      </div>
      <div className="flex gap-2">
        <Button variant="secondary" onClick={() => downloadAdminFile(pdfPath, file(number)).catch((e) => toast.error(extractErrorMessage(e, "Download failed.")))}>
          <Download aria-hidden className="h-3.5 w-3.5" /> PDF
        </Button>
        {canSend && (
          <Button variant="ghost" onClick={() => send(kind, id)}>
            <Send aria-hidden className="h-3.5 w-3.5" /> Email
          </Button>
        )}
      </div>
    </li>
  );
  const empty = !papers.invoice && papers.receipts.length === 0 && papers.credit_notes.length === 0;
  return (
    <Card title="Payment papers" description="Receipt when money comes in, tax invoice once the booking is confirmed and paid, credit note for each refund.">
      {empty ? (
        <p className="text-sm text-slate-500">None yet. {papers.invoice_pending_reason}</p>
      ) : (
        <ul className="divide-y divide-slate-200">
          {papers.invoice
            ? row(
                papers.invoice.id,
                "Tax invoice",
                papers.invoice.number,
                `${formatMoney(papers.invoice.total_minor_units, papers.invoice.currency)} · ${formatDate(papers.invoice.issued_at)} · ${
                  papers.invoice.sent_at ? `sent ${formatDate(papers.invoice.sent_at)}` : papers.invoice.delivery_status
                }`,
                `/invoices/${papers.invoice.id}/pdf`,
                "invoice",
                papers.invoice.id
              )
            : null}
          {papers.receipts.map((r) =>
            row(r.id, "Receipt", r.number, `${formatMoney(r.amount_minor_units, r.currency)} · ${formatDate(r.issued_at)}${r.method ? ` · ${r.method}` : ""}`, `/receipts/${r.payment_id}/pdf`, "receipt", r.payment_id)
          )}
          {papers.credit_notes.map((c) =>
            row(c.id, "Credit note", c.number, `${formatMoney(c.amount_minor_units, c.currency)} · ${formatDate(c.issued_at)}${c.reason ? ` · ${c.reason}` : ""}`, `/credit-notes/${c.id}/pdf`, "credit", c.id)
          )}
        </ul>
      )}
      {!empty && !papers.invoice && papers.invoice_pending_reason && <p className="mt-2 text-xs text-slate-500">No invoice yet: {papers.invoice_pending_reason}</p>}
    </Card>
  );
}

export default function BookingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { can } = useAdminMe();
  const [tab, setTab] = useState<Tab>("overview");
  const [simple, setSimple] = useState<SimpleAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [checkInNote, setCheckInNote] = useState("");

  const { data: booking, error, isLoading, mutate } = useSWR(`/v1/admin/bookings/${id}`, () =>
    adminApi.GET("/bookings/{id}", { params: { path: { id } } }).then(unwrap<AdminBooking>)
  );
  const { data: overview, mutate: mutateOverview } = useSWR(`/v1/admin/bookings/${id}/overview`, () =>
    adminApi.GET("/bookings/{id}/overview", { params: { path: { id } } }).then(unwrap<Overview>)
  );
  const { data: timeline, mutate: mutateTimeline } = useSWR(`/v1/admin/bookings/${id}/timeline`, () =>
    adminApi.GET("/bookings/{id}/timeline", { params: { path: { id } } }).then(unwrap<TimelineItem[]>)
  );
  const { data: auditLog } = useSWR(tab === "history" ? `/v1/admin/audit-log?target_type=booking&target_id=${id}` : null, () =>
    adminApi.GET("/audit-log", { params: { query: { target_type: "booking", target_id: id, pageSize: 50 } } }).then(unwrapPaginated<AuditLogEntry>)
  );

  const refreshAll = () => Promise.all([mutate(), mutateOverview(), mutateTimeline()]);

  async function runSimple(reason?: string) {
    if (!simple) return;
    setBusy(true);
    const path = { params: { path: { id } } };
    try {
      if (simple === "reject") await adminApi.POST("/bookings/{id}/reject", { ...path, body: { reason: reason || undefined } }).then(unwrap);
      if (simple === "confirm") await adminApi.POST("/bookings/{id}/confirm", { ...path, body: {} }).then(unwrap);
      if (simple === "complete") await adminApi.POST("/bookings/{id}/complete", { ...path, body: {} }).then(unwrap);
      toast.success(SIMPLE[simple].done);
      setSimple(null);
      await refreshAll();
    } catch (err) {
      toast.error(extractErrorMessage(err, "That action failed."));
    } finally {
      setBusy(false);
    }
  }

  async function checkIn() {
    setBusy(true);
    try {
      const r = await adminApi.POST("/bookings/{id}/check-in", { params: { path: { id } }, body: { note: checkInNote.trim() || undefined } }).then(unwrap);
      toast.success(r.already ? "Already checked in." : "Checked in.");
      setCheckInOpen(false);
      setCheckInNote("");
      await refreshAll();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Couldn't check in."));
    } finally {
      setBusy(false);
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-3" role="status" aria-label="Loading">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (error || !booking) return <ErrorState message={extractErrorMessage(error, "Failed to load this booking.")} onRetry={() => mutate()} />;

  const st = bookingState(booking);
  const slot = slotLines(booking.start_at, booking.end_at, booking.location.timezone);
  const manage = can("bookings.manage");
  const paid = booking.pricing.total_amount_minor_units <= 0 || booking.payments.some((p) => ["success", "partially_refunded", "refunded"].includes(p.status));
  const startsIn = new Date(booking.start_at).getTime() - Date.now();
  const canCheckIn = manage && booking.status === "confirmed" && !booking.check_in && startsIn < 12 * 3_600_000;
  const failed = (timeline ?? []).filter((t) => t.status === "failed" || t.status === "bounced").length;
  const scheduled = (timeline ?? []).filter((t) => t.status === "scheduled").length;

  return (
    <>
      <button type="button" onClick={() => router.push("/bookings")} className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft aria-hidden className="h-3.5 w-3.5" /> Bookings
      </button>

      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-mono text-xl font-semibold tracking-wide text-slate-900">{booking.booking_code}</h1>
            <span className="text-sm text-slate-400">#{booking.booking_number}</span>
            <Badge tone={st.tone} dot>
              {st.label}
            </Badge>
            {st.hint && <span className="text-xs text-slate-500">{st.hint}</span>}
          </div>
          <p className="mt-1 text-sm text-slate-600">
            <Link href={`/locations/${booking.location.id}`} className="font-medium text-slate-900 hover:underline">
              {booking.location.title}
            </Link>
            {booking.listing_code ? <span className="text-slate-400"> · {booking.listing_code}</span> : null} · {slot.day}, {slot.time}
          </p>
          <p className="text-xs text-slate-500">
            Made {formatDateTime(booking.created_at)} · {booking.booking_type.replace("_", " ")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {manage && (
            <Button variant="secondary" onClick={() => setSendOpen(true)}>
              <Send aria-hidden className="h-3.5 w-3.5" /> Send message
            </Button>
          )}
          {manage && booking.status === "requested" && booking.pricing_status !== "awaiting_quote" && (
            <>
              {/* Nobody can accept a booking that isn't paid for (the server refuses it too). */}
              <Button variant="primary" disabled={!paid} title={paid ? undefined : "The booker hasn't paid yet"} onClick={() => setSimple("confirm")}>
                {paid ? "Accept" : "Not paid yet"}
              </Button>
              <Button variant="danger" onClick={() => setSimple("reject")}>
                Decline
              </Button>
            </>
          )}
          {canCheckIn && <Button onClick={() => setCheckInOpen(true)}>Check in</Button>}
          {manage && booking.status === "confirmed" && <Button onClick={() => setSimple("complete")}>Mark completed</Button>}
          {manage && (booking.status === "requested" || booking.status === "confirmed") && (
            <Button variant="danger" onClick={() => setCancelOpen(true)}>
              Cancel booking
            </Button>
          )}
        </div>
      </div>

      {booking.hold_expires_at && (
        <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
          Unpaid: this booking holds its slot without a payment. The hold{" "}
          {new Date(booking.hold_expires_at).getTime() < Date.now() ? "has lapsed and will be released within a minute" : `ends ${relativeTime(booking.hold_expires_at)}`}. The host can&apos;t see it until it&apos;s paid.
        </p>
      )}
      {booking.pricing_status === "awaiting_quote" && booking.status === "requested" && (
        <p className="mb-4 rounded-lg bg-sky-50 px-3 py-2.5 text-sm text-sky-800">Price request: the host sends a price (or declines). Until then it doesn&apos;t hold the slot.</p>
      )}
      {booking.status === "cancelled" && (
        <p className="mb-4 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
          Cancelled {formatDateTime(booking.cancelled_at)}
          {overview?.cancelled_by ? ` by ${overview.cancelled_by.name ?? overview.cancelled_by.role}${overview.cancelled_by.name ? ` (${overview.cancelled_by.role === "admin" ? "team" : overview.cancelled_by.role})` : ""}` : ""}
          {booking.cancellation_reason ? `: ${booking.cancellation_reason}` : ""}
        </p>
      )}

      <Tabs<Tab>
        label="Booking sections"
        value={tab}
        onChange={setTab}
        items={[
          { value: "overview", label: "Overview" },
          {
            value: "messages",
            label: "Messages",
            badge: failed ? (
              <Badge tone="danger">{failed}</Badge>
            ) : scheduled ? (
              <Badge tone="info">{scheduled}</Badge>
            ) : undefined,
          },
          { value: "papers", label: "Payment & papers" },
          { value: "history", label: "Audit log" },
        ]}
      />

      {tab === "overview" && (
        <div role="tabpanel" id="panel-overview" aria-labelledby="tab-overview" className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {overview ? <PassPanel bookingId={id} overview={overview} /> : <Skeleton className="h-48 w-full" />}
            <Card title="Slot and place">
              <KeyValues
                items={[
                  { label: "Date", value: slot.day },
                  { label: "Time", value: `${slot.time} (${booking.location.timezone})` },
                  { label: "Listing", value: booking.location.title },
                  { label: "Address", value: overview?.listing?.address || "—" },
                  { label: "Booking", value: overview?.listing?.price_on_request ? "Price on request" : overview?.listing?.instant ? "Instant" : "Request to book" },
                ]}
              />
            </Card>
            {booking.shoot && (
              <Card title="Shoot">
                <KeyValues
                  items={[
                    { label: "Shoot type", value: booking.shoot.type ?? "—" },
                    { label: "People on set", value: booking.shoot.crew_size ?? "—" },
                    { label: "Project", value: booking.shoot.project_name ?? "—" },
                    { label: "Production", value: booking.shoot.production_name ?? "—" },
                    { label: "Terms accepted", value: booking.shoot.terms_accepted_at ? formatDateTime(booking.shoot.terms_accepted_at) : "—" },
                  ]}
                />
                {booking.shoot.notes && <p className="mt-3 whitespace-pre-wrap text-sm text-slate-600">{booking.shoot.notes}</p>}
              </Card>
            )}
          </div>
          <div className="space-y-4">
            {overview ? (
              <>
                <PersonPanel title="Booker" person={overview.booker} role="booker" />
                <PersonPanel title="Host" person={overview.host} role="host" />
              </>
            ) : (
              <>
                <Skeleton className="h-48 w-full" />
                <Skeleton className="h-48 w-full" />
              </>
            )}
            {can("messages.access") && (
              <Link href={`/conversations?booking_id=${id}`} className="block text-sm text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline">
                Conversations about this booking →
              </Link>
            )}
          </div>
        </div>
      )}

      {tab === "messages" && (
        <div role="tabpanel" id="panel-messages" aria-labelledby="tab-messages" className="space-y-4">
          <Card
            title="Messages and activity"
            description="Every email, text and push about this booking, what people did, and reminders still to go. Newest first."
            actions={
              manage ? (
                <Button variant="secondary" onClick={() => setSendOpen(true)}>
                  <Send aria-hidden className="h-3.5 w-3.5" /> Send message
                </Button>
              ) : undefined
            }
          >
            {timeline ? <Timeline items={timeline} bookingId={id} canManage={manage} onChanged={refreshAll} /> : <Skeleton className="h-40 w-full" />}
          </Card>
          <NotificationDeliveryPanel bookingId={id} />
        </div>
      )}

      {tab === "papers" && (
        <div role="tabpanel" id="panel-papers" aria-labelledby="tab-papers" className="grid gap-4 lg:grid-cols-2">
          <Card title="Price">
            <KeyValues
              items={[
                { label: "Venue price", value: formatMoney(booking.pricing.base_amount_minor_units, booking.pricing.currency) },
                { label: "Service fee", value: formatMoney(booking.pricing.platform_fee_minor_units, booking.pricing.currency) },
                { label: "Tax", value: formatMoney(booking.pricing.tax_minor_units, booking.pricing.currency) },
                { label: "Discount", value: `−${formatMoney(booking.pricing.discount_minor_units, booking.pricing.currency)}` },
                { label: "Total", value: <strong>{formatMoney(booking.pricing.total_amount_minor_units, booking.pricing.currency)}</strong> },
              ]}
            />
            {overview?.refund && (
              <p className="mt-3 text-xs text-slate-500">
                Paid {formatMoney(overview.refund.paid_minor_units, booking.pricing.currency)} · refunded {formatMoney(overview.refund.refunded_minor_units, booking.pricing.currency)} · refundable{" "}
                {formatMoney(overview.refund.refundable_minor_units, booking.pricing.currency)}
              </p>
            )}
          </Card>
          <Card title="Payments">
            {booking.payments.length === 0 ? (
              <p className="text-sm text-slate-500">No payment started yet.</p>
            ) : (
              <ul className="divide-y divide-slate-200 text-sm">
                {booking.payments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                    <Link href={`/payments/${p.id}`} className="text-slate-700 underline-offset-2 hover:underline">
                      {formatMoney(p.amount_minor_units, booking.pricing.currency)} · {formatDateTime(p.created_at)}
                    </Link>
                    <StatusBadge status={p.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <div className="lg:col-span-2">
            {overview ? <PapersPanel overview={overview} canSend={can("invoices.manage")} onChanged={refreshAll} /> : <Skeleton className="h-32 w-full" />}
          </div>
        </div>
      )}

      {tab === "history" && (
        <div role="tabpanel" id="panel-history" aria-labelledby="tab-history">
          <Card title="Audit log" description="What the team did to this booking.">
            {!auditLog ? (
              <Skeleton className="h-24 w-full" />
            ) : auditLog.data.length === 0 ? (
              <p className="text-sm text-slate-500">No team actions recorded.</p>
            ) : (
              <ul className="divide-y divide-slate-200 text-sm">
                {auditLog.data.map((entry) => (
                  <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      {entry.action.replace(/^ADMIN_/, "").replace(/_/g, " ").toLowerCase()}
                      {entry.reason && <span className="text-slate-500"> · {entry.reason}</span>}
                    </span>
                    <span className="text-xs text-slate-400">{formatDateTime(entry.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      <SendMessageDialog bookingId={id} open={sendOpen} onOpenChange={setSendOpen} onSent={refreshAll} />
      <CancelBookingDialog
        bookingId={id}
        bookingCode={booking.booking_code}
        refundable={overview?.refund?.refundable_minor_units ?? null}
        currency={booking.pricing.currency}
        canRefund={can("payments.refund")}
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        onDone={refreshAll}
      />
      <Dialog open={checkInOpen} onOpenChange={setCheckInOpen} title="Check in by hand" description="For when the booker can't show their pass. Recorded with your name.">
        <label htmlFor="checkin-note" className="mb-1.5 block text-[13px] font-medium text-slate-700">
          Note (optional)
        </label>
        <textarea id="checkin-note" rows={2} value={checkInNote} onChange={(e) => setCheckInNote(e.target.value)} className={INPUT_CLASS} placeholder="e.g. Host confirmed by phone" />
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setCheckInOpen(false)}>
            Close
          </Button>
          <Button variant="primary" disabled={busy} onClick={checkIn}>
            Check in
          </Button>
        </div>
      </Dialog>
      {simple && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setSimple(null)}
          title={SIMPLE[simple].title}
          description={SIMPLE[simple].description}
          confirmLabel={SIMPLE[simple].label}
          danger={SIMPLE[simple].danger}
          optionalReason={simple === "reject"}
          busy={busy}
          onConfirm={runSimple}
        />
      )}
    </>
  );
}
