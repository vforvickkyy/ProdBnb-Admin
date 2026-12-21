"use client";

import useSWR from "swr";
import { adminApi, unwrap } from "@/lib/api";
import type { components } from "@/types/admin-api";

type CatalogItem = components["schemas"]["AdminCatalogItem"];
export type CatalogKind = "categories" | "amenities" | "use-cases" | "space-types";

/**
 * Catalog lists change rarely (only on the Catalog page, which refreshes this same cache after each edit),
 * so the pickers on every listing screen reuse what's loaded for five minutes instead of asking again on
 * each page.
 */
export const RARELY_CHANGING = { dedupingInterval: 5 * 60_000, revalidateIfStale: false } as const;

export function useCatalogOptions(kind: CatalogKind) {
  const { data, error, isLoading, mutate } = useSWR(
    `/v1/admin/catalog/${kind}`,
    () => adminApi.GET("/catalog/{kind}", { params: { path: { kind } } }).then(unwrap<CatalogItem[]>),
    RARELY_CHANGING,
  );
  return { items: data ?? [], error, isLoading, mutate };
}
