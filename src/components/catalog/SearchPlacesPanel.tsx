"use client";

import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { MapPin, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState, extractErrorMessage } from "@/components/ui/ErrorState";
import { TextField } from "@/components/ui/Field";
import { Skeleton } from "@/components/ui/Skeleton";
import { Switch } from "@/components/ui/Switch";
import { Table } from "@/components/ui/Table";
import { adminApi, unwrap } from "@/lib/api";
import type { components } from "@/types/admin-api";

type Place = components["schemas"]["AdminSearchPlace"];

interface Draft {
  name: string;
  aliases: string;
  latitude: string;
  longitude: string;
  radius_km: string;
  is_active: boolean;
}

const EMPTY: Draft = {
  name: "",
  aliases: "",
  latitude: "",
  longitude: "",
  radius_km: "20",
  is_active: true,
};

function words(text: string): string[] {
  return [
    ...new Set(
      text
        .split(",")
        .map((w) => w.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
}

/**
 * How wide each place is for search: "court room in Chandigarh" looks 25 km around Chandigarh's centre,
 * so Mohali and Panchkula count. Cities with listings work without being listed here (15 km); this list is
 * for places that need a different width or other names ("chd", "tricity", "simla").
 */
export function SearchPlacesPanel({ manage }: { manage: boolean }) {
  const { data, error, isLoading, mutate } = useSWR(
    "/v1/admin/search-places",
    () => adminApi.GET("/search-places").then(unwrap<Place[]>),
  );
  const [editing, setEditing] = useState<Place | "new" | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [deleting, setDeleting] = useState<Place | null>(null);
  const [busy, setBusy] = useState(false);

  function open(place: Place | "new") {
    setEditing(place);
    setDraft(
      place === "new"
        ? EMPTY
        : {
            name: place.name,
            aliases: place.aliases.join(", "),
            latitude: String(place.latitude),
            longitude: String(place.longitude),
            radius_km: String(place.radius_km),
            is_active: place.is_active,
          },
    );
  }

  const lat = Number(draft.latitude);
  const lng = Number(draft.longitude);
  const radius = Number(draft.radius_km);
  const invalid =
    draft.name.trim() === "" ||
    draft.latitude.trim() === "" ||
    draft.longitude.trim() === "" ||
    !(lat >= -90 && lat <= 90) ||
    !(lng >= -180 && lng <= 180) ||
    !(radius >= 1 && radius <= 200);

  async function save() {
    if (!editing || invalid) return;
    setBusy(true);
    const body = {
      name: draft.name.trim(),
      aliases: words(draft.aliases),
      latitude: lat,
      longitude: lng,
      radius_km: radius,
      is_active: draft.is_active,
    };
    try {
      if (editing === "new") {
        await adminApi.POST("/search-places", { body }).then(unwrap);
        toast.success(`Added “${body.name}”.`);
      } else {
        await adminApi
          .PATCH("/search-places/{placeId}", {
            params: { path: { placeId: editing.id } },
            body,
          })
          .then(unwrap);
        toast.success(`Saved “${body.name}”.`);
      }
      setEditing(null);
      await mutate();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Could not save the place."));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await adminApi
        .DELETE("/search-places/{placeId}", {
          params: { path: { placeId: deleting.id } },
        })
        .then(unwrap);
      toast.success(`Removed “${deleting.name}”.`);
      setDeleting(null);
      await mutate();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Could not remove the place."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-sm text-slate-600">
          How far around each place search looks. “Court room in Chandigarh”
          searches {placeWidth(data, "Chandigarh")} around Chandigarh, so Mohali
          and Panchkula count too. Any city that has listings works without
          being listed here (15 km); add a place to give it a different width or
          other names people type.
        </p>
        {manage && (
          <Button variant="primary" onClick={() => open("new")}>
            <Plus aria-hidden className="h-4 w-4" /> Add place
          </Button>
        )}
      </div>

      {isLoading ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : error || !data ? (
        <ErrorState
          message={extractErrorMessage(error, "Failed to load places.")}
          onRetry={() => mutate()}
        />
      ) : data.length === 0 ? (
        <EmptyState title="No places yet." />
      ) : (
        <Table
          caption="Search places"
          rows={data}
          rowKey={(p) => p.id}
          onRowClick={manage ? (p) => open(p) : undefined}
          columns={[
            {
              key: "name",
              header: "Place",
              render: (p) => (
                <span className="flex items-center gap-2">
                  <MapPin aria-hidden className="h-3.5 w-3.5 text-slate-400" />
                  <span className="font-medium text-slate-900">{p.name}</span>
                  {!p.is_active && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">
                      Off
                    </span>
                  )}
                </span>
              ),
            },
            {
              key: "aliases",
              header: "Also typed as",
              render: (p) => (
                <span className="text-slate-500">
                  {p.aliases.join(", ") || "—"}
                </span>
              ),
            },
            {
              key: "radius",
              header: "Width",
              render: (p) => `${p.radius_km} km`,
            },
            {
              key: "count",
              header: "Listings inside",
              render: (p) => p.listing_count,
            },
            {
              key: "actions",
              header: "",
              className: "w-20 text-right",
              render: (p) =>
                manage ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleting(p);
                    }}
                    className="text-xs font-medium text-slate-500 hover:text-red-700"
                  >
                    Remove
                  </button>
                ) : null,
            },
          ]}
        />
      )}

      <Dialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        title={editing === "new" ? "Add place" : "Edit place"}
      >
        <div className="space-y-4">
          <TextField
            label="Name"
            value={draft.name}
            maxLength={120}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            autoFocus
          />
          <TextField
            label="Also typed as (optional)"
            value={draft.aliases}
            onChange={(e) => setDraft({ ...draft, aliases: e.target.value })}
            hint="Separate with commas, e.g. “chd, tricity”. Small spelling slips are understood without adding them."
          />
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField
              label="Centre latitude"
              inputMode="decimal"
              value={draft.latitude}
              onChange={(e) => setDraft({ ...draft, latitude: e.target.value })}
            />
            <TextField
              label="Centre longitude"
              inputMode="decimal"
              value={draft.longitude}
              onChange={(e) =>
                setDraft({ ...draft, longitude: e.target.value })
              }
            />
            <TextField
              label="Width (km)"
              type="number"
              min={1}
              max={200}
              value={draft.radius_km}
              onChange={(e) =>
                setDraft({ ...draft, radius_km: e.target.value })
              }
            />
          </div>
          <p className="text-xs text-slate-500">
            Tip: in Google Maps, right-click the centre of the place and click
            the numbers to copy them. A town is usually 10–15 km, a city with
            its neighbours 25 km.
          </p>
          <Switch
            checked={draft.is_active}
            onChange={(v) => setDraft({ ...draft, is_active: v })}
            label="Used by search"
            description="Switch off to stop using this entry without deleting it."
          />
          <div className="flex justify-end gap-2">
            <Button onClick={() => setEditing(null)}>Cancel</Button>
            <Button variant="primary" onClick={save} disabled={busy || invalid}>
              {busy ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Remove “${deleting?.name ?? ""}”?`}
        description="Search will still find it if it has listings (15 km wide), or through Google."
        confirmLabel="Remove"
        danger
        busy={busy}
        onConfirm={remove}
      />
    </div>
  );
}

function placeWidth(data: Place[] | undefined, name: string): string {
  const p = data?.find((x) => x.name === name);
  return p ? `${p.radius_km} km` : "25 km";
}
