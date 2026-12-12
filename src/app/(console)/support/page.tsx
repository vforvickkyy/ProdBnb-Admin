"use client";

import { Suspense, useCallback, useEffect } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import useSWR, { mutate as mutateGlobal } from "swr";
import { AlertTriangle, Globe, Smartphone } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState, extractErrorMessage } from "@/components/ui/ErrorState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { SearchInput } from "@/components/ui/SearchInput";
import { Segmented } from "@/components/ui/Segmented";
import { Skeleton } from "@/components/ui/Skeleton";
import { adminApi, unwrap, unwrapPaginated } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDateTime, relativeTime } from "@/lib/format";
import { useRouter } from "@/lib/navigation";
import { useAdminList } from "@/lib/useAdminList";
import { SUPPORT_SUMMARY_KEY } from "@/lib/useNavCounts";
import {
  inboxQuery,
  SOURCE_LABELS,
  STATUS_LABELS,
  STATUS_TONES,
  useSupportRealtime,
  type InboxView,
  type SupportTicket,
} from "@/lib/support";

const PAGE_SIZE = 30;

interface Summary {
  open: number;
  waiting: number;
  resolved: number;
  urgent: number;
  unassigned: number;
  mine: number;
  needs_reply: number;
}

function SummaryTile({ label, value, active, onClick, tone }: { label: string; value?: number; active: boolean; onClick: () => void; tone?: "danger" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-xl border bg-white px-4 py-3 text-left shadow-card transition-colors hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400",
        active ? "border-accent-500 ring-1 ring-accent-500/30" : "border-slate-200",
      )}
    >
      <div className="text-xs text-slate-500">{label}</div>
      <div className={cn("mt-1 text-2xl font-semibold tabular-nums", tone === "danger" && (value ?? 0) > 0 ? "text-red-600" : "text-slate-900")}>
        {value ?? "–"}
      </div>
    </button>
  );
}

function TicketRow({ ticket }: { ticket: SupportTicket }) {
  const SourceIcon = ticket.source === "web" ? Globe : Smartphone;
  return (
    <Link
      href={`/support/${ticket.id}`}
      className="flex flex-col gap-2 border-b border-slate-100 px-4 py-3.5 transition-colors last:border-b-0 hover:bg-slate-50 focus:outline-none focus-visible:bg-slate-50 sm:flex-row sm:items-start sm:gap-4"
    >
      <div className="flex shrink-0 items-center gap-2 sm:w-28 sm:flex-col sm:items-start sm:gap-1">
        <span className="font-mono text-xs font-medium text-slate-700">{ticket.ref}</span>
        <Badge tone={STATUS_TONES[ticket.status]} dot>
          {STATUS_LABELS[ticket.status]}
        </Badge>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {ticket.needs_reply && <span className="h-2 w-2 rounded-full bg-accent-500" aria-label="New message from the customer" />}
          <span className={cn("truncate text-sm text-slate-900", ticket.needs_reply ? "font-semibold" : "font-medium")}>
            {ticket.customer?.name ?? "Customer"}
          </span>
          <span className="text-xs text-slate-500">· {ticket.topic_title}</span>
          {ticket.priority === "urgent" && (
            <Badge tone="danger">
              <AlertTriangle aria-hidden className="mr-0.5 inline h-3 w-3" /> Urgent
            </Badge>
          )}
          {ticket.audience === "host" && <Badge tone="info">Host</Badge>}
        </div>
        <p className="mt-0.5 line-clamp-1 text-[13px] text-slate-600">{ticket.last_message_preview || ticket.subject}</p>
        {ticket.booking && (
          <p className="mt-0.5 text-xs text-slate-500">
            Booking {ticket.booking.ref} · {ticket.booking.place} · {ticket.booking.when}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-3 text-xs text-slate-500 sm:flex-col sm:items-end sm:gap-1">
        <span title={formatDateTime(ticket.last_message_at)}>{relativeTime(ticket.last_message_at)}</span>
        <span>{ticket.assigned_to ? ticket.assigned_to.name : "Unassigned"}</span>
        <span className="inline-flex items-center gap-1">
          <SourceIcon aria-hidden className="h-3 w-3" /> {SOURCE_LABELS[ticket.source] ?? ticket.source}
        </span>
      </div>
    </Link>
  );
}

function SupportInboxInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const view = (searchParams.get("view") as InboxView | null) ?? "needs_reply";
  const search = searchParams.get("search") ?? "";
  const page = Number(searchParams.get("page") ?? "1");

  function go(next: { view?: InboxView; search?: string; page?: number }) {
    const params = new URLSearchParams();
    params.set("view", next.view ?? view);
    const s = next.search ?? search;
    if (s) params.set("search", s);
    if (next.page && next.page > 1) params.set("page", String(next.page));
    router.replace(`/support?${params.toString()}`, { scroll: false });
  }

  const { data: summary, mutate: refreshSummary } = useSWR(SUPPORT_SUMMARY_KEY, () => adminApi.GET("/support/summary").then(unwrap<Summary>), {
    refreshInterval: 30_000,
  });

  const fetcher = useCallback(
    () =>
      adminApi
        .GET("/support/tickets", {
          params: { query: { page, pageSize: PAGE_SIZE, ...(search ? { search } : inboxQuery(view)) } },
        })
        .then(unwrapPaginated<SupportTicket>),
    [page, view, search],
  );
  const listKey = `/v1/admin/support/tickets?view=${view}&search=${search}&page=${page}`;
  const { rows, meta, isLoading, error, refresh } = useAdminList<SupportTicket>(listKey, fetcher);

  // Live: any new message or change anywhere refreshes the list and the counts. A slow timer
  // (below) covers a dropped connection.
  useSupportRealtime("support-team", () => {
    void refresh();
    void refreshSummary();
    void mutateGlobal(SUPPORT_SUMMARY_KEY);
  });
  useEffect(() => {
    const timer = window.setInterval(() => void refresh(), 45_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const views: { value: InboxView; label: string }[] = [
    { value: "needs_reply", label: "Needs reply" },
    { value: "mine", label: "Mine" },
    { value: "unassigned", label: "Unassigned" },
    { value: "urgent", label: "Urgent" },
    { value: "waiting", label: "Waiting" },
    { value: "resolved", label: "Resolved" },
    { value: "all", label: "All" },
  ];

  return (
    <>
      <PageHeader
        title="Support inbox"
        description="Chats people start from the app and the website. Urgent reasons come first. Replies reach the customer in the app straight away, with a notification; internal notes stay with the team."
      />

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <SummaryTile label="Needs reply" value={summary?.open} active={view === "needs_reply"} onClick={() => go({ view: "needs_reply", search: "", page: 1 })} />
        <SummaryTile label="Unassigned" value={summary?.unassigned} active={view === "unassigned"} onClick={() => go({ view: "unassigned", search: "", page: 1 })} />
        <SummaryTile label="Urgent" value={summary?.urgent} tone="danger" active={view === "urgent"} onClick={() => go({ view: "urgent", search: "", page: 1 })} />
        <SummaryTile label="Mine" value={summary?.mine} active={view === "mine"} onClick={() => go({ view: "mine", search: "", page: 1 })} />
      </div>

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Segmented<InboxView> label="Show" value={view} onChange={(next) => go({ view: next, search: "", page: 1 })} options={views} />
        <div className="lg:w-80">
          <SearchInput label="Search chats" value={search} onChange={(v) => go({ search: v, page: 1 })} placeholder="SUP number, name or phone…" />
        </div>
      </div>

      {isLoading && !meta ? (
        <Skeleton className="h-72 w-full rounded-xl" />
      ) : error ? (
        <ErrorState message={extractErrorMessage(error, "Failed to load support chats.")} onRetry={refresh} />
      ) : rows.length === 0 ? (
        <EmptyState
          title={search ? "No chats match" : view === "needs_reply" ? "All caught up" : "No chats here"}
          description={search ? "Try the SUP number, the person's name or their phone." : "New chats from the apps and the website appear here as they arrive."}
        />
      ) : (
        <>
          <Card className="overflow-hidden p-0">
            {rows.map((t) => (
              <TicketRow key={t.id} ticket={t} />
            ))}
          </Card>
          {meta && meta.total > PAGE_SIZE && (
            <div className="mt-4">
              <Pagination page={meta.page} pageSize={meta.pageSize} total={meta.total} onPageChange={(p) => go({ page: p })} label="Support chats" />
            </div>
          )}
        </>
      )}
    </>
  );
}

export default function SupportInboxPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <SupportInboxInner />
    </Suspense>
  );
}
