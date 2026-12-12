"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import useSWR, { mutate as mutateGlobal } from "swr";
import { toast } from "sonner";
import { ArrowLeft, Copy, ImagePlus, Lock, Mail, MessageSquareText, Phone, Send, X } from "lucide-react";
import { Badge, StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ErrorState, extractErrorMessage } from "@/components/ui/ErrorState";
import { INPUT_CLASS, SelectField } from "@/components/ui/Field";
import { Skeleton } from "@/components/ui/Skeleton";
import { adminApi, unwrap } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime, formatMoney, relativeTime } from "@/lib/format";
import { SUPPORT_SUMMARY_KEY } from "@/lib/useNavCounts";
import { prepareImage, putWithProgress } from "@/lib/upload";
import {
  groupByDay,
  SOURCE_LABELS,
  STATUS_LABELS,
  STATUS_TONES,
  useSupportRealtime,
  type SupportCustomer,
  type SupportMessage,
  type SupportStatus,
  type SupportTicket,
} from "@/lib/support";
import type { components } from "@/types/admin-api";

type SavedReply = components["schemas"]["AdminSupportSavedReply"];
interface Detail {
  ticket: SupportTicket;
  messages: SupportMessage[];
  customer: SupportCustomer;
}
interface Pending {
  key: string;
  preview: string;
  width?: number;
  height?: number;
}

function MessageBubble({ message }: { message: SupportMessage }) {
  if (message.author === "system") {
    return (
      <div className="mx-auto max-w-lg rounded-lg bg-slate-50 px-3 py-2 text-center text-xs leading-5 text-slate-500">
        {message.body}
        <div className="mt-0.5 text-[11px] text-slate-400">{formatDateTime(message.created_at)} · automatic</div>
      </div>
    );
  }
  const mine = message.author === "team";
  return (
    <div className={cn("flex", mine ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-6 sm:max-w-[70%]",
          message.is_internal
            ? "border border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100"
            : mine
              ? "bg-accent-600 text-white"
              : "bg-slate-100 text-slate-900",
        )}
      >
        {message.is_internal && (
          <div className="mb-1 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide">
            <Lock aria-hidden className="h-3 w-3" /> Internal note
          </div>
        )}
        {message.body && <p className="whitespace-pre-wrap break-words">{message.body}</p>}
        {message.attachments.length > 0 && (
          <div className="mt-2 grid grid-cols-2 gap-2">
            {message.attachments.map((a) => (
              <a key={a.key} href={a.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg">
                {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived links */}
                <img src={a.url} alt="Photo in the chat" className="h-32 w-full object-cover" />
              </a>
            ))}
          </div>
        )}
        <div className={cn("mt-1 text-[11px]", mine && !message.is_internal ? "text-white/70" : "text-slate-500")}>
          {mine ? `${message.sender_name ?? "Support"} · ` : ""}
          {formatDateTime(message.created_at)}
        </div>
      </div>
    </div>
  );
}

function CustomerPanel({ customer, ticket }: { customer: SupportCustomer; ticket: SupportTicket }) {
  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${what} copied.`);
    } catch {
      toast.error(`Could not copy the ${what.toLowerCase()}.`);
    }
  }
  return (
    <div className="space-y-4">
      <Card title="Customer">
        <div className="space-y-2 text-sm">
          <Link href={`/users/${customer.id}`} className="font-semibold text-slate-900 hover:underline">
            {customer.name}
          </Link>
          <div className="flex flex-wrap gap-1">
            {customer.roles.map((r) => (
              <Badge key={r}>{r}</Badge>
            ))}
          </div>
          {customer.email && (
            <div className="flex items-center gap-2">
              <a href={`mailto:${customer.email}`} className="inline-flex min-w-0 items-center gap-1.5 text-slate-700 hover:underline">
                <Mail aria-hidden className="h-4 w-4 shrink-0 text-slate-400" /> <span className="truncate">{customer.email}</span>
              </a>
              <button type="button" aria-label="Copy email" onClick={() => void copy(customer.email!, "Email")} className="text-slate-400 hover:text-slate-700">
                <Copy aria-hidden className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {customer.phone && (
            <a href={`tel:${customer.phone.replace(/[^\d+]/g, "")}`} className="flex items-center gap-1.5 text-slate-700 hover:underline">
              <Phone aria-hidden className="h-4 w-4 text-slate-400" /> {customer.phone}
            </a>
          )}
          {customer.member_since && <p className="text-xs text-slate-500">Member since {formatDate(customer.member_since)}</p>}
          <p className="text-xs text-slate-500">
            Wrote from the {ticket.audience === "host" ? "host" : "booker"} side · {SOURCE_LABELS[ticket.source] ?? ticket.source}
          </p>
        </div>
      </Card>

      {ticket.booking && (
        <Card title="About this booking">
          <Link href={`/bookings/${ticket.booking.id}`} className="block text-sm hover:underline">
            <span className="font-medium text-slate-900">{ticket.booking.ref}</span> · {ticket.booking.place}
          </Link>
          <p className="mt-1 text-xs text-slate-500">{ticket.booking.when}</p>
          <div className="mt-2">
            <StatusBadge status={ticket.booking.status} />
          </div>
        </Card>
      )}

      <Card title="Recent bookings">
        {customer.bookings.length === 0 ? (
          <p className="text-sm text-slate-500">None yet.</p>
        ) : (
          <ul className="space-y-2.5">
            {customer.bookings.slice(0, 8).map((b) => (
              <li key={`${b.as}-${b.id}`} className="text-sm">
                <Link href={`/bookings/${b.id}`} className="font-medium text-slate-900 hover:underline">
                  {b.ref}
                </Link>{" "}
                <span className="text-slate-600">· {b.place}</span>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>{b.when}</span>
                  <span>{formatMoney(b.total_minor_units, b.currency)}</span>
                  {b.as === "host" && <Badge tone="info">as host</Badge>}
                  <StatusBadge status={b.status} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {customer.listings.length > 0 && (
        <Card title="Their listings">
          <ul className="space-y-2">
            {customer.listings.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-2 text-sm">
                <Link href={`/locations/${l.id}`} className="truncate text-slate-900 hover:underline">
                  {l.title || "Untitled listing"}
                </Link>
                <StatusBadge status={l.status} />
              </li>
            ))}
          </ul>
        </Card>
      )}

      {customer.other_tickets.length > 0 && (
        <Card title="Other chats">
          <ul className="space-y-2">
            {customer.other_tickets.map((t) => (
              <li key={t.id} className="text-sm">
                <Link href={`/support/${t.id}`} className="font-mono text-xs font-medium text-slate-800 hover:underline">
                  {t.ref}
                </Link>{" "}
                <span className="text-slate-600">· {t.topic_title}</span>
                <span className="ml-1 text-xs text-slate-500">{relativeTime(t.created_at)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

export default function SupportChatPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const key = `/v1/admin/support/tickets/${id}`;
  const { data, error, isLoading, mutate } = useSWR(key, () =>
    adminApi.GET("/support/tickets/{id}", { params: { path: { id } } }).then(unwrap<Detail>),
  );
  const { data: assignees } = useSWR("/v1/admin/support/assignees", () =>
    adminApi.GET("/support/assignees").then(unwrap<{ id: string; name: string; team_role: string }[]>),
  );
  const { data: savedReplies } = useSWR("/v1/admin/support/saved-replies", () => adminApi.GET("/support/saved-replies").then(unwrap<SavedReply[]>));

  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  const [savedOpen, setSavedOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const markRead = useCallback(async () => {
    await adminApi.POST("/support/tickets/{id}/read", { params: { path: { id } } }).catch(() => undefined);
    void mutateGlobal(SUPPORT_SUMMARY_KEY);
  }, [id]);

  // Opening the chat counts as reading it.
  useEffect(() => {
    if (data?.ticket.needs_reply) void markRead();
  }, [data?.ticket.needs_reply, markRead]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [data?.messages.length]);

  useSupportRealtime(id ? `support:${id}` : null, () => void mutate());
  useEffect(() => {
    const timer = window.setInterval(() => void mutate(), 30_000);
    return () => window.clearInterval(timer);
  }, [mutate]);

  const groups = useMemo(() => groupByDay(data?.messages ?? []), [data?.messages]);

  async function update(body: { status?: SupportStatus; priority?: "normal" | "urgent"; assigned_to?: string | null }, done: string) {
    try {
      await adminApi.PATCH("/support/tickets/{id}", { params: { path: { id } }, body }).then(unwrap);
      toast.success(done);
      void mutate();
      void mutateGlobal(SUPPORT_SUMMARY_KEY);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Could not update the chat."));
    }
  }

  async function addPhotos(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      for (const file of Array.from(files).slice(0, 4 - pending.length)) {
        const blob = await prepareImage(file);
        const type = (blob.type || file.type) as "image/jpeg" | "image/png" | "image/webp";
        const slot = await adminApi
          .POST("/support/attachments", { body: { content_type: type, size_bytes: blob.size } })
          .then(unwrap<{ key: string; upload_url: string }>);
        await putWithProgress(slot.upload_url, blob, type);
        setPending((p) => [...p, { key: slot.key, preview: URL.createObjectURL(blob) }]);
      }
    } catch (err) {
      toast.error(extractErrorMessage(err, "Could not add the photo."));
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function send(status?: SupportStatus) {
    const text = body.trim();
    if (!text && pending.length === 0) return;
    setSending(status ?? "send");
    try {
      await adminApi
        .POST("/support/tickets/{id}/messages", {
          params: { path: { id } },
          body: {
            body: text,
            attachments: pending.map((p) => ({ key: p.key })),
            internal,
            ...(status && !internal ? { status } : {}),
            client_message_id: crypto.randomUUID(),
          },
        })
        .then(unwrap);
      setBody("");
      pending.forEach((p) => URL.revokeObjectURL(p.preview));
      setPending([]);
      toast.success(internal ? "Note added." : status === "resolved" ? "Sent and resolved." : "Reply sent.");
      void mutate();
      void mutateGlobal(SUPPORT_SUMMARY_KEY);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Could not send."));
    } finally {
      setSending(null);
    }
  }

  if (isLoading) return <Skeleton className="h-[70vh] w-full rounded-xl" />;
  if (error || !data) return <ErrorState message={extractErrorMessage(error, "Could not load this chat.")} onRetry={() => void mutate()} />;

  const { ticket, customer } = data;

  return (
    <div className="space-y-5">
      <div>
        <Link href="/support" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
          <ArrowLeft aria-hidden className="h-4 w-4" /> Inbox
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{ticket.topic_title}</h1>
          <span className="font-mono text-sm text-slate-500">{ticket.ref}</span>
          <Badge tone={STATUS_TONES[ticket.status]} dot>
            {STATUS_LABELS[ticket.status]}
          </Badge>
          {ticket.priority === "urgent" && <Badge tone="danger">Urgent</Badge>}
        </div>
        <p className="mt-1 text-sm text-slate-500">
          {customer.name} · started {relativeTime(ticket.created_at)}
        </p>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <Card className="p-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <SelectField
                label="Status"
                value={ticket.status}
                onChange={(e) => void update({ status: e.target.value as SupportStatus }, "Status changed.")}
              >
                <option value="open">Needs reply</option>
                <option value="waiting">Waiting on customer</option>
                <option value="resolved">Resolved</option>
              </SelectField>
              <SelectField
                label="Priority"
                value={ticket.priority}
                onChange={(e) => void update({ priority: e.target.value as "normal" | "urgent" }, "Priority changed.")}
              >
                <option value="normal">Normal</option>
                <option value="urgent">Urgent</option>
              </SelectField>
              <SelectField
                label="Handled by"
                value={ticket.assigned_to?.id ?? ""}
                onChange={(e) => void update({ assigned_to: e.target.value || null }, e.target.value ? "Assigned." : "Unassigned.")}
              >
                <option value="">Nobody yet</option>
                {(assignees ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </SelectField>
            </div>
          </Card>

          <Card className="p-0">
            <div className="max-h-[60vh] min-h-[320px] space-y-4 overflow-y-auto p-4" aria-live="polite">
              {groups.map((g) => (
                <div key={g.day} className="space-y-3">
                  <div className="text-center text-[11px] font-medium uppercase tracking-wide text-slate-400">{g.day}</div>
                  {g.items.map((m) => (
                    <MessageBubble key={m.id} message={m} />
                  ))}
                </div>
              ))}
              <div ref={bottom} />
            </div>

            <div className={cn("border-t p-4", internal ? "border-amber-200 bg-amber-50/60 dark:border-amber-500/30 dark:bg-amber-500/5" : "border-slate-100")}>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div role="radiogroup" aria-label="Message type" className="inline-flex rounded-lg bg-slate-100 p-0.5">
                  {[
                    { v: false, label: "Reply to customer" },
                    { v: true, label: "Internal note" },
                  ].map((o) => (
                    <button
                      key={o.label}
                      type="button"
                      role="radio"
                      aria-checked={internal === o.v}
                      onClick={() => setInternal(o.v)}
                      className={cn(
                        "h-7 rounded-md px-2.5 text-[13px] font-medium",
                        internal === o.v ? "bg-white text-slate-900 shadow-sm dark:bg-slate-300" : "text-slate-500 hover:text-slate-900",
                      )}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <Button variant="ghost" onClick={() => setSavedOpen((o) => !o)} aria-expanded={savedOpen}>
                    <MessageSquareText aria-hidden className="mr-1 h-4 w-4" /> Saved replies
                  </Button>
                  {savedOpen && (
                    <div className="absolute right-0 z-20 mt-1 max-h-72 w-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-pop">
                      {(savedReplies ?? []).length === 0 ? (
                        <p className="p-3 text-sm text-slate-500">
                          None yet.{" "}
                          <Link href="/support/saved-replies" className="underline">
                            Add one
                          </Link>
                        </p>
                      ) : (
                        savedReplies!.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => {
                              setBody((b) => (b.trim() ? `${b.trimEnd()}\n\n${r.body}` : r.body).replace(/\{name\}/g, customer.name.split(" ")[0] ?? ""));
                              setSavedOpen(false);
                            }}
                            className="block w-full rounded-lg px-3 py-2 text-left hover:bg-slate-50"
                          >
                            <div className="text-sm font-medium text-slate-900">{r.title}</div>
                            <div className="line-clamp-2 text-xs text-slate-500">{r.body}</div>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>

              <label htmlFor="support-reply" className="sr-only">
                {internal ? "Internal note" : "Reply"}
              </label>
              <textarea
                id="support-reply"
                rows={4}
                maxLength={4000}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send();
                }}
                placeholder={internal ? "Only the team sees this." : `Write to ${customer.name.split(" ")[0]}…`}
                className={INPUT_CLASS}
              />

              {pending.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {pending.map((p) => (
                    <div key={p.key} className="relative">
                      {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
                      <img src={p.preview} alt="Photo to send" className="h-16 w-16 rounded-lg object-cover" />
                      <button
                        type="button"
                        aria-label="Remove photo"
                        onClick={() => setPending((all) => all.filter((x) => x.key !== p.key))}
                        className="absolute -right-1.5 -top-1.5 rounded-full bg-slate-900 p-0.5 text-white"
                      >
                        <X aria-hidden className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <input
                    ref={fileInput}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    className="hidden"
                    onChange={(e) => void addPhotos(e.target.files)}
                  />
                  <Button variant="ghost" disabled={uploading || pending.length >= 4} onClick={() => fileInput.current?.click()}>
                    <ImagePlus aria-hidden className="mr-1 h-4 w-4" /> {uploading ? "Adding…" : "Photo"}
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!internal && ticket.status !== "resolved" && (
                    <Button variant="secondary" disabled={sending !== null || (!body.trim() && pending.length === 0)} onClick={() => void send("resolved")}>
                      {sending === "resolved" ? "Sending…" : "Send & resolve"}
                    </Button>
                  )}
                  <Button disabled={sending !== null || (!body.trim() && pending.length === 0)} onClick={() => void send()}>
                    <Send aria-hidden className="mr-1 h-4 w-4" />
                    {sending === "send" ? "Sending…" : internal ? "Add note" : "Send reply"}
                  </Button>
                </div>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                {internal
                  ? "Internal notes are never shown to the customer."
                  : "The customer gets a notification. If they haven't read it in 10 minutes, it's also emailed. Ctrl/⌘ + Enter sends."}
              </p>
            </div>
          </Card>
        </div>

        <CustomerPanel customer={customer} ticket={ticket} />
      </div>
    </div>
  );
}
