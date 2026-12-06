"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Bell, CalendarClock, CircleCheck, Mail, MessageSquareText, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Badge, BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { extractErrorMessage } from "@/components/ui/ErrorState";
import { adminApi, unwrap } from "@/lib/api";
import { formatDateTime, relativeTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { components } from "@/types/admin-api";

export type TimelineItem = components["schemas"]["BookingTimelineItem"];
type Filter = "all" | "email" | "sms" | "push" | "action" | "scheduled";

const STATUS: Record<TimelineItem["status"], { label: string; tone: BadgeTone }> = {
  scheduled: { label: "Scheduled", tone: "info" },
  queued: { label: "Queued", tone: "warning" },
  sent: { label: "Sent", tone: "success" },
  delivered: { label: "Delivered", tone: "success" },
  opened: { label: "Opened", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
  bounced: { label: "Bounced", tone: "danger" },
  skipped: { label: "Skipped", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  done: { label: "Done", tone: "neutral" },
};

const CHANNEL_LABEL = { email: "Email", sms: "SMS", push: "Push" } as const;
const AUDIENCE_LABEL: Record<string, string> = { booker: "Booker", host: "Host", team: "Team", other: "Someone else" };

function Icon({ item }: { item: TimelineItem }) {
  const cls = "h-3.5 w-3.5";
  if (item.type === "scheduled") return <CalendarClock aria-hidden className={cls} />;
  if (item.type === "action") return <CircleCheck aria-hidden className={cls} />;
  if (item.channel === "email") return <Mail aria-hidden className={cls} />;
  if (item.channel === "sms") return <MessageSquareText aria-hidden className={cls} />;
  if (item.channel === "push") return <Bell aria-hidden className={cls} />;
  return <UserRound aria-hidden className={cls} />;
}

/**
 * What was sent (email / SMS / push), to whom, when, how it went and who sent it; what people did;
 * and what is scheduled to go. Used on the booking page and on a person's page.
 */
export function Timeline({
  items,
  bookingId,
  canManage,
  onChanged,
  showBooking = false,
}: {
  items: TimelineItem[];
  bookingId?: string;
  canManage: boolean;
  onChanged?: () => void;
  showBooking?: boolean;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState<string | null>(null);
  const shown = useMemo(
    () =>
      items.filter((i) =>
        filter === "all" ? true : filter === "action" ? i.type === "action" : filter === "scheduled" ? i.type === "scheduled" : i.channel === filter && i.type === "message"
      ),
    [items, filter]
  );
  const counts = useMemo(() => {
    const c = { email: 0, sms: 0, push: 0, failed: 0, scheduled: 0 };
    for (const i of items) {
      if (i.type === "message" && i.channel) c[i.channel]++;
      if (i.status === "failed" || i.status === "bounced") c.failed++;
      if (i.status === "scheduled") c.scheduled++;
    }
    return c;
  }, [items]);

  async function act(item: TimelineItem, action: "send_now" | "cancel") {
    const target = item.booking?.id ?? bookingId;
    if (!target) return;
    const messageId = item.id.replace(/^scheduled:/, "");
    setBusy(item.id);
    try {
      const path = { params: { path: { id: target, messageId } } };
      if (action === "send_now") {
        const r = await adminApi.POST("/bookings/{id}/scheduled/{messageId}/send-now", path).then(unwrap);
        toast.success(r.result === "sent" ? "Reminder sent." : "Not sent: the host has already answered.");
      } else {
        await adminApi.POST("/bookings/{id}/scheduled/{messageId}/cancel", path).then(unwrap);
        toast.success("Reminder cancelled.");
      }
      onChanged?.();
    } catch (e) {
      toast.error(extractErrorMessage(e, "That didn't work."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Segmented<Filter>
          label="Show"
          value={filter}
          options={[
            { value: "all", label: "All" },
            { value: "email", label: `Email ${counts.email || ""}`.trim() },
            { value: "sms", label: `SMS ${counts.sms || ""}`.trim() },
            { value: "push", label: `Push ${counts.push || ""}`.trim() },
            { value: "action", label: "Actions" },
            { value: "scheduled", label: `Scheduled ${counts.scheduled || ""}`.trim() },
          ]}
          onChange={setFilter}
        />
        {counts.failed > 0 && (
          <Badge tone="danger" dot>
            {counts.failed} failed
          </Badge>
        )}
      </div>
      {shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">Nothing here yet.</p>
      ) : (
        <ol className="relative space-y-0">
          {shown.map((item, index) => {
            const st = STATUS[item.status];
            const future = item.status === "scheduled";
            return (
              <li key={item.id} className="relative flex gap-3 pb-4">
                {index < shown.length - 1 && <span aria-hidden className="absolute left-[13px] top-7 h-[calc(100%-20px)] w-px bg-slate-200" />}
                <span
                  className={cn(
                    "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border",
                    item.status === "failed" || item.status === "bounced"
                      ? "border-red-200 bg-red-50 text-red-600"
                      : future
                        ? "border-dashed border-accent-300 bg-accent-50 text-accent-700"
                        : "border-slate-200 bg-white text-slate-500"
                  )}
                >
                  <Icon item={item} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-medium text-slate-900">{item.title}</span>
                    {item.channel && <span className="text-xs text-slate-500">{CHANNEL_LABEL[item.channel]}</span>}
                    {item.type !== "action" && (
                      <Badge tone={st.tone} dot>
                        {st.label}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    <time dateTime={item.at} title={formatDateTime(item.at)}>
                      {future ? `Due ${relativeTime(item.at)}` : formatDateTime(item.at)}
                    </time>
                    {item.audience && item.recipient && (
                      <>
                        {" · to "}
                        {AUDIENCE_LABEL[item.audience] ?? item.audience} {item.recipient.name}
                      </>
                    )}
                    {item.to && <span className="break-all"> ({item.to})</span>}
                    {" · "}
                    {item.by ? (
                      <span>
                        by {item.by.name}
                        {item.by.role === "host" || item.by.role === "booker" ? ` (${item.by.role})` : ""}
                      </span>
                    ) : (
                      <span>automatic</span>
                    )}
                    {showBooking && item.booking && (
                      <>
                        {" · "}
                        <Link href={`/bookings/${item.booking.id}`} className="font-mono text-slate-700 underline-offset-2 hover:underline">
                          {item.booking.code}
                        </Link>
                      </>
                    )}
                  </p>
                  {item.detail && (
                    <p className={cn("mt-1 text-xs", item.status === "failed" || item.status === "bounced" ? "text-red-700" : "text-slate-600")}>{item.detail}</p>
                  )}
                  {canManage && item.actions && item.actions.length > 0 && (
                    <div className="mt-2 flex gap-2">
                      {item.actions.includes("send_now") && (
                        <Button variant="secondary" disabled={busy === item.id} onClick={() => act(item, "send_now")}>
                          Send now
                        </Button>
                      )}
                      {item.actions.includes("cancel") && (
                        <Button variant="ghost" disabled={busy === item.id} onClick={() => act(item, "cancel")}>
                          Cancel reminder
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
