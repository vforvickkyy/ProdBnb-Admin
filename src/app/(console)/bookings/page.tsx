"use client";

import { Suspense, useCallback, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/lib/navigation";
import { Badge, StatusBadge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState, extractErrorMessage } from "@/components/ui/ErrorState";
import { Pagination } from "@/components/ui/Pagination";
import { Column, Table } from "@/components/ui/Table";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { CsvExportButton } from "@/components/ui/CsvExportButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { SearchInput } from "@/components/ui/SearchInput";
import { Segmented } from "@/components/ui/Segmented";
import { INPUT_CLASS } from "@/components/ui/Field";
import { adminApi, unwrapPaginated } from "@/lib/api";
import { AdminBooking, bookingState, latestPayment, slotLines } from "@/lib/bookings";
import { formatMoney, personName, relativeTime } from "@/lib/format";
import { useAdminList } from "@/lib/useAdminList";

type PaymentState = "" | "paid" | "unpaid" | "unpaid_hold";

const PAGE_SIZE = 20;
const STATUS_OPTIONS = [
  { value: "requested", label: "Requested" },
  { value: "confirmed", label: "Confirmed" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
  { value: "rejected", label: "Declined" },
] as const;

/** A two-line cell: the main fact, then a quieter second line. */
function Two({ top, bottom, mono = false }: { top: React.ReactNode; bottom?: React.ReactNode; mono?: boolean }) {
  return (
    <div className="min-w-0 leading-tight">
      <div className={mono ? "font-mono text-[13px] font-medium text-slate-900" : "truncate font-medium text-slate-900"}>{top}</div>
      {bottom && <div className="mt-0.5 truncate text-xs text-slate-500">{bottom}</div>}
    </div>
  );
}

export default function BookingsPage() {
  return (
    <Suspense fallback={<TableSkeleton columns={7} />}>
      <BookingsPageInner />
    </Suspense>
  );
}

function BookingsPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const page = Number(searchParams.get("page") ?? "1");
  const q = searchParams.get("q") ?? "";
  const status = searchParams.get("status") ?? "";
  const startAfter = searchParams.get("start_after") ?? "";
  const startBefore = searchParams.get("start_before") ?? "";
  const sort = (searchParams.get("sort") ?? "created_at_desc") as "created_at_desc" | "start_at_desc";
  const paymentState = (searchParams.get("payment_state") ?? "") as PaymentState;

  function updateParams(next: Record<string, string | undefined>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(next)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    if (!("page" in next)) params.delete("page");
    router.push(`/bookings?${params.toString()}`);
  }

  const listKey = `/v1/admin/bookings?page=${page}&q=${q}&status=${status}&start_after=${startAfter}&start_before=${startBefore}&payment_state=${paymentState}&sort=${sort}`;
  const fetchPage = useCallback(
    (pageNumber: number, pageSize: number) =>
      adminApi
        .GET("/bookings", {
          params: {
            query: {
              page: pageNumber,
              pageSize,
              q: q || undefined,
              sort,
              status: (status || undefined) as never,
              start_after: startAfter ? new Date(startAfter).toISOString() : undefined,
              start_before: startBefore ? new Date(`${startBefore}T23:59:59`).toISOString() : undefined,
              payment_state: paymentState || undefined,
            },
          },
        })
        .then(unwrapPaginated<AdminBooking>),
    [q, status, startAfter, startBefore, paymentState, sort]
  );
  const fetcher = useCallback(() => fetchPage(page, PAGE_SIZE), [fetchPage, page]);
  const { rows, meta, isLoading, error, refresh } = useAdminList<AdminBooking>(listKey, fetcher);

  const columns: Column<AdminBooking>[] = useMemo(
    () => [
      {
        key: "booking",
        header: "Booking",
        render: (b) => <Two mono top={b.booking_code} bottom={`#${b.booking_number} · made ${relativeTime(b.created_at)}`} />,
      },
      {
        key: "listing",
        header: "Listing",
        className: "max-w-[220px]",
        render: (b) => <Two top={b.location.title} bottom={[b.listing_code, b.location.city].filter(Boolean).join(" · ")} />,
      },
      { key: "booker", header: "Booker", render: (b) => <Two top={personName(b.booker)} bottom={b.shoot?.production_name ?? b.shoot?.type ?? undefined} /> },
      { key: "host", header: "Host", render: (b) => <Two top={personName(b.location.host)} bottom={b.location.region ?? undefined} /> },
      {
        key: "slot",
        header: "Slot",
        render: (b) => {
          const s = slotLines(b.start_at, b.end_at, b.location.timezone);
          return <Two top={s.day} bottom={s.time} />;
        },
      },
      {
        key: "status",
        header: "Status",
        render: (b) => {
          const st = bookingState(b);
          const hold = b.hold_expires_at
            ? new Date(b.hold_expires_at).getTime() < Date.now()
              ? "Hold lapsing now"
              : `Hold ends ${relativeTime(b.hold_expires_at)}`
            : null;
          return (
            <div className="leading-tight">
              <Badge tone={st.tone} dot>
                {st.label}
              </Badge>
              {(hold || st.hint) && <div className="mt-1 text-xs text-slate-500">{hold ?? st.hint}</div>}
            </div>
          );
        },
      },
      {
        key: "amount",
        header: "Amount",
        className: "text-right",
        render: (b) => {
          const p = latestPayment(b);
          return (
            <div className="text-right leading-tight">
              <div className="font-medium tabular-nums text-slate-900">{formatMoney(b.pricing.total_amount_minor_units, b.pricing.currency)}</div>
              <div className="mt-1">{p ? <StatusBadge status={p.status} /> : <span className="text-xs text-slate-400">No payment</span>}</div>
            </div>
          );
        },
      },
    ],
    []
  );

  return (
    <>
      <PageHeader
        title="Bookings"
        description="Every booking, including ones a host can't see yet because nobody has paid. Search by booking code, #number, name, email, phone or listing."
        actions={
          <CsvExportButton<AdminBooking>
            filename="bookings"
            fetchPage={fetchPage}
            columns={[
              { header: "Booking code", value: (b) => b.booking_code },
              { header: "Number", value: (b) => b.booking_number },
              { header: "Listing", value: (b) => b.location.title },
              { header: "Listing ID", value: (b) => b.listing_code },
              { header: "City", value: (b) => b.location.city },
              { header: "Booker", value: (b) => personName(b.booker) },
              { header: "Host", value: (b) => personName(b.location.host) },
              { header: "Type", value: (b) => b.booking_type },
              { header: "Start", value: (b) => b.start_at },
              { header: "End", value: (b) => b.end_at },
              { header: "Status", value: (b) => bookingState(b).label },
              { header: "Checked in", value: (b) => b.checked_in_at },
              { header: "Latest payment", value: (b) => latestPayment(b)?.status ?? null },
              { header: "Invoice", value: (b) => b.invoice_number },
              { header: "Base (minor)", value: (b) => b.pricing.base_amount_minor_units },
              { header: "Platform fee (minor)", value: (b) => b.pricing.platform_fee_minor_units },
              { header: "Tax (minor)", value: (b) => b.pricing.tax_minor_units },
              { header: "Discount (minor)", value: (b) => b.pricing.discount_minor_units },
              { header: "Total (minor)", value: (b) => b.pricing.total_amount_minor_units },
              { header: "Currency", value: (b) => b.pricing.currency },
              { header: "Cancellation reason", value: (b) => b.cancellation_reason },
              { header: "Made", value: (b) => b.created_at },
            ]}
          />
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="w-full sm:w-80">
          <SearchInput
            value={q}
            onChange={(v) => updateParams({ q: v.trim() || undefined })}
            placeholder="HKB-7Q4M9KX, #42, name, phone…"
            label="Search bookings"
          />
        </div>
        <Segmented<PaymentState>
          label="Payment"
          value={paymentState}
          options={[
            { value: "", label: "All" },
            { value: "paid", label: "Paid" },
            { value: "unpaid", label: "Unpaid" },
            { value: "unpaid_hold", label: "Unpaid holds" },
          ]}
          onChange={(v) => updateParams({ payment_state: v || undefined })}
        />
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-slate-500">
          Status
          <select aria-label="Filter by status" value={status} onChange={(e) => updateParams({ status: e.target.value || undefined })} className={`${INPUT_CLASS} h-8 w-40`}>
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-slate-500">
          Shoot from
          <input type="date" value={startAfter} onChange={(e) => updateParams({ start_after: e.target.value || undefined })} className={`${INPUT_CLASS} h-8 w-40`} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-slate-500">
          Shoot until
          <input type="date" value={startBefore} onChange={(e) => updateParams({ start_before: e.target.value || undefined })} className={`${INPUT_CLASS} h-8 w-40`} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-slate-500">
          Order
          <select aria-label="Order" value={sort} onChange={(e) => updateParams({ sort: e.target.value === "created_at_desc" ? undefined : e.target.value })} className={`${INPUT_CLASS} h-8 w-44`}>
            <option value="created_at_desc">Newest bookings first</option>
            <option value="start_at_desc">Latest shoot date first</option>
          </select>
        </label>
        {(q || status || startAfter || startBefore || paymentState || sort !== "created_at_desc") && (
          <button type="button" onClick={() => router.push("/bookings")} className="h-8 text-[13px] text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline">
            Clear filters
          </button>
        )}
      </div>

      {isLoading && !meta ? (
        <TableSkeleton columns={7} />
      ) : error ? (
        <ErrorState message={extractErrorMessage(error, "Failed to load bookings.")} onRetry={refresh} />
      ) : rows.length === 0 ? (
        <EmptyState title={q ? `No booking matches “${q}”.` : "No bookings match these filters."} />
      ) : (
        <>
          <Table columns={columns} rows={rows} rowKey={(b) => b.id} onRowClick={(b) => router.push(`/bookings/${b.id}`)} caption="Bookings" />
          {meta && <Pagination page={meta.page} pageSize={meta.pageSize} total={meta.total} onPageChange={(p) => updateParams({ page: String(p) })} label="Bookings" />}
        </>
      )}
    </>
  );
}
