"use client";

import { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { extractErrorMessage } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { adminApi, unwrap } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { components } from "@/types/admin-api";

type Option = components["schemas"]["BookingSendOption"];
type Channel = "email" | "sms" | "push";
const CHANNELS: { key: Channel; label: string }[] = [
  { key: "email", label: "Email" },
  { key: "sms", label: "SMS" },
  { key: "push", label: "Push" },
];

/**
 * The send menu: pick a message for the booker or host, then the channels. A channel that can't be
 * used is shown greyed out with the reason; sending the same thing twice within a minute is refused
 * by the server.
 */
export function SendMessageDialog({
  bookingId,
  open,
  onOpenChange,
  onSent,
  initial,
}: {
  bookingId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSent: () => void;
  initial?: { key: string; audience: "booker" | "host" };
}) {
  const { data: options, error } = useSWR(open ? `/v1/admin/bookings/${bookingId}/send-options` : null, () =>
    adminApi.GET("/bookings/{id}/send-options", { params: { path: { id: bookingId } } }).then(unwrap<Option[]>)
  );
  const [pick, setPick] = useState<string | null>(initial ? `${initial.audience}:${initial.key}` : null);
  const [channels, setChannels] = useState<Set<Channel>>(new Set());
  const [busy, setBusy] = useState(false);

  const chosen = useMemo(() => options?.find((o) => `${o.audience}:${o.key}` === pick) ?? null, [options, pick]);

  // Choosing a message preselects every channel it can go through.
  useEffect(() => {
    if (!chosen) return;
    setChannels(new Set(CHANNELS.filter((c) => chosen.channels[c.key].available).map((c) => c.key)));
  }, [chosen]);

  useEffect(() => {
    if (open) setPick(initial ? `${initial.audience}:${initial.key}` : null);
  }, [open, initial]);

  async function send() {
    if (!chosen) return;
    setBusy(true);
    try {
      const r = await adminApi
        .POST("/bookings/{id}/messages", { params: { path: { id: bookingId } }, body: { message: chosen.key, audience: chosen.audience, channels: [...channels] } })
        .then(unwrap);
      if (r.sent.length) toast.success(`${chosen.label} sent by ${r.sent.join(", ")}.`);
      for (const s of r.skipped) toast.warning(`${s.channel.toUpperCase()} not sent: ${s.reason}`);
      onSent();
      onOpenChange(false);
    } catch (e) {
      toast.error(extractErrorMessage(e, "Couldn't send it."));
    } finally {
      setBusy(false);
    }
  }

  const groups: { audience: "booker" | "host"; title: string }[] = [
    { audience: "booker", title: "To the booker" },
    { audience: "host", title: "To the host" },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Send a message" description="Sent now, recorded in the timeline with your name." wide>
      {error ? (
        <p className="text-sm text-red-700">{extractErrorMessage(error, "Couldn't load the messages.")}</p>
      ) : !options ? (
        <div className="space-y-2" role="status" aria-label="Loading">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            {groups.map((g) => (
              <fieldset key={g.audience}>
                <legend className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">{g.title}</legend>
                <div className="space-y-1.5">
                  {options
                    .filter((o) => o.audience === g.audience)
                    .map((o) => {
                      const id = `${o.audience}:${o.key}`;
                      const disabled = Boolean(o.unavailable);
                      return (
                        <label
                          key={id}
                          className={cn(
                            "flex cursor-pointer gap-2.5 rounded-lg border px-3 py-2 transition-colors",
                            pick === id ? "border-accent-500 bg-accent-50/60" : "border-slate-200 hover:border-slate-300",
                            disabled && "cursor-not-allowed opacity-55 hover:border-slate-200"
                          )}
                        >
                          <input type="radio" name="message" className="mt-1" disabled={disabled} checked={pick === id} onChange={() => setPick(id)} />
                          <span className="min-w-0">
                            <span className="block text-sm font-medium text-slate-900">{o.label}</span>
                            <span className="block text-xs text-slate-500">{o.unavailable ?? o.description}</span>
                          </span>
                        </label>
                      );
                    })}
                </div>
              </fieldset>
            ))}
          </div>

          {chosen && (
            <fieldset>
              <legend className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">Send by</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {CHANNELS.map((c) => {
                  const state = chosen.channels[c.key];
                  return (
                    <label
                      key={c.key}
                      className={cn("flex gap-2 rounded-lg border border-slate-200 px-3 py-2", !state.available && "cursor-not-allowed bg-slate-50 opacity-60")}
                    >
                      <input
                        type="checkbox"
                        className="mt-1"
                        disabled={!state.available}
                        checked={channels.has(c.key)}
                        onChange={(e) =>
                          setChannels((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(c.key);
                            else next.delete(c.key);
                            return next;
                          })
                        }
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-slate-900">{c.label}</span>
                        {state.reason && <span className="block text-xs text-slate-500">{state.reason}</span>}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            <Button variant="primary" disabled={!chosen || channels.size === 0 || busy} onClick={send}>
              {busy ? "Sending…" : "Send now"}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
