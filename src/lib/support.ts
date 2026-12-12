"use client";

import { useEffect, useRef } from "react";
import type { components } from "@/types/admin-api";
import { supabase } from "@/lib/supabase";

/** Wording and small helpers for the Support section (help centre + support chats). */

export type SupportTicket = components["schemas"]["AdminSupportTicket"];
export type SupportMessage = components["schemas"]["AdminSupportMessage"];
export type SupportCustomer = components["schemas"]["AdminSupportCustomer"];
export type SupportStatus = SupportTicket["status"];

export const STATUS_LABELS: Record<SupportStatus, string> = {
  open: "Needs reply",
  waiting: "Waiting on customer",
  resolved: "Resolved",
};

export const STATUS_TONES: Record<SupportStatus, "warning" | "info" | "success"> = {
  open: "warning",
  waiting: "info",
  resolved: "success",
};

export const SOURCE_LABELS: Record<string, string> = { ios: "iPhone app", android: "Android app", web: "Website" };

export const AUDIENCE_LABELS: Record<"all" | "booker" | "host", string> = { all: "Everyone", booker: "Bookers", host: "Hosts" };

export const BOOKING_STEP_LABELS: Record<"none" | "optional" | "required", string> = {
  none: "No booking step",
  optional: "Booking optional",
  required: "Booking required",
};

/** Symbols the apps can show for a category or reason. Names only: each app maps them to its own icon. */
export const SUPPORT_ICONS = [
  "help",
  "calendar",
  "card",
  "refund",
  "camera",
  "person",
  "home",
  "bank",
  "shield",
  "ticket",
  "exclamation",
  "star",
] as const;

/** Inbox views. */
export type InboxView = "needs_reply" | "mine" | "unassigned" | "urgent" | "waiting" | "resolved" | "all";

export function inboxQuery(view: InboxView): {
  status?: "open" | "waiting" | "resolved" | "active";
  priority?: "urgent";
  assigned?: "me" | "none";
} {
  switch (view) {
    case "needs_reply":
      return { status: "open" };
    case "mine":
      return { status: "active", assigned: "me" };
    case "unassigned":
      return { status: "active", assigned: "none" };
    case "urgent":
      return { status: "active", priority: "urgent" };
    case "waiting":
      return { status: "waiting" };
    case "resolved":
      return { status: "resolved" };
    default:
      return {};
  }
}

/** "a-b-c" from a title, for new FAQ articles, categories and reasons. */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** Messages in time order, with a day heading wherever the day changes. */
export function groupByDay<T extends { created_at: string }>(messages: T[]): { day: string; items: T[] }[] {
  const out: { day: string; items: T[] }[] = [];
  for (const m of messages) {
    const day = new Date(m.created_at).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
    const last = out[out.length - 1];
    if (last && last.day === day) last.items.push(m);
    else out.push({ day, items: [m] });
  }
  return out;
}

/**
 * Listens to a private Supabase Realtime topic (`support-team` or `support:<id>`) and calls
 * `onEvent` for each broadcast. Pages also refresh on a slow timer, so a dropped socket only
 * delays updates; it never loses them.
 */
export function useSupportRealtime(topic: string | null, onEvent: (event: string, payload: Record<string, unknown>) => void): void {
  const handler = useRef(onEvent);
  handler.current = onEvent;

  useEffect(() => {
    if (!topic) return;
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    void (async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (cancelled || !session) return;
      await supabase.realtime.setAuth(session.access_token);
      channel = supabase
        .channel(topic, { config: { private: true } })
        .on("broadcast", { event: "support.message" }, ({ payload }) => handler.current("support.message", payload as Record<string, unknown>))
        .on("broadcast", { event: "support.ticket" }, ({ payload }) => handler.current("support.ticket", payload as Record<string, unknown>))
        .subscribe();
    })();
    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [topic]);
}

/** What the automatic first reply looks like once {ref} and {hours} are filled in. */
export function previewAutoReply(template: string, hours: string, ref = "SUP-1042"): string {
  return template.replaceAll("{ref}", ref).replaceAll("{hours}", hours);
}
