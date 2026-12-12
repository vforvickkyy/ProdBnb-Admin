"use client";

import useSWR from "swr";
import { adminApi, unwrap } from "@/lib/api";
import type { NavCountKey } from "@/lib/nav";
import type { AdminPermission } from "@/lib/useAdminMe";

/** SWR key of the support counts, so pages can refresh the sidebar right after a change. */
export const SUPPORT_SUMMARY_KEY = "/v1/admin/support/summary";

/**
 * Live counts for the sidebar ("Host requests 3"). Fetched only once the admin's permissions are
 * known and include the page, refreshed every minute and whenever the tab comes back into focus.
 */
export function useNavCounts(permissions?: readonly AdminPermission[]): Partial<Record<NavCountKey, number>> {
  const allowed = permissions?.includes("host_requests.manage") ?? false;
  const { data } = useSWR(
    allowed ? "/v1/admin/host-requests/summary" : null,
    () => adminApi.GET("/host-requests/summary").then(unwrap<{ new: number; contacted: number }>),
    { refreshInterval: 60_000, revalidateOnFocus: true },
  );
  const supportAllowed = permissions?.includes("support.manage") ?? false;
  const { data: support } = useSWR(
    supportAllowed ? SUPPORT_SUMMARY_KEY : null,
    () => adminApi.GET("/support/summary").then(unwrap<{ needs_reply: number }>),
    { refreshInterval: 30_000, revalidateOnFocus: true },
  );
  return {
    ...(data ? { hostRequests: data.new } : {}),
    ...(support ? { support: support.needs_reply } : {}),
  };
}

/** "3", "99+", or nothing for zero. */
export function navCountLabel(count: number | undefined): string | null {
  if (!count || count <= 0) return null;
  return count > 99 ? "99+" : String(count);
}
