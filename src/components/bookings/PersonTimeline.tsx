"use client";

import useSWR from "swr";
import { ErrorState, extractErrorMessage } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { adminApi, unwrap } from "@/lib/api";
import { useAdminMe } from "@/lib/useAdminMe";
import { Timeline, TimelineItem } from "./Timeline";

/** Everything sent to one person (all their bookings) and what they did, newest first. */
export function PersonTimeline({ userId }: { userId: string }) {
  const { can } = useAdminMe();
  const { data, error, mutate } = useSWR(`/v1/admin/users/${userId}/timeline`, () =>
    adminApi.GET("/users/{id}/timeline", { params: { path: { id: userId } } }).then(unwrap<TimelineItem[]>)
  );
  if (error) return <ErrorState message={extractErrorMessage(error, "Couldn't load messages.")} onRetry={() => mutate()} />;
  if (!data) return <Skeleton className="h-32 w-full" />;
  return <Timeline items={data} canManage={can("bookings.manage")} onChanged={() => mutate()} showBooking />;
}
