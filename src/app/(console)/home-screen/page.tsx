"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import useSWR from "swr";
import { ArrowDown, ArrowUp, GripVertical, Pencil, Plus, Trash2 } from "lucide-react";
import { CoverUploader } from "@/components/CoverUploader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState, extractErrorMessage } from "@/components/ui/ErrorState";
import { SelectField, TextField } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { Switch } from "@/components/ui/Switch";
import { adminApi, unwrap } from "@/lib/api";
import { cn } from "@/lib/cn";
import { BRAND_NAME } from "@/lib/config";
import { emptyForm, formBody, formFrom, formProblem, HOME_KINDS, moved, previewTitle, TILE_KINDS, type HomeKind, type HomeSection, type SectionForm } from "@/lib/homeSections";
import { useAdminMe } from "@/lib/useAdminMe";
import type { components } from "@/types/admin-api";

type Collection = components["schemas"]["CollectionSummary"];
type Hero = components["schemas"]["AdminHomeHero"];
type Place = components["schemas"]["AdminSearchPlace"];

const ICON_BUTTON = "rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30";

export default function HomeScreenPage() {
  const { can } = useAdminMe();
  const manage = can("catalog.manage");
  const { data, error, isLoading, mutate } = useSWR("/v1/admin/home-sections", () => adminApi.GET("/home-sections").then(unwrap<HomeSection[]>));
  const { data: collections } = useSWR("/v1/admin/collections", () => adminApi.GET("/collections").then(unwrap<Collection[]>));
  const { data: places } = useSWR("/v1/admin/search-places", () => adminApi.GET("/search-places").then(unwrap<Place[]>));
  const [form, setForm] = useState<SectionForm | null>(null);
  const [editing, setEditing] = useState<HomeSection | null>(null);
  const [deleting, setDeleting] = useState<HomeSection | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);

  const rows = data ?? [];
  const problem = form ? formProblem(form) : null;
  const set = (patch: Partial<SectionForm>) => setForm((f) => (f ? { ...f, ...patch } : f));

  async function run(work: () => Promise<unknown>, success: string | null, failure: string) {
    setBusy(true);
    try {
      await work();
      if (success) toast.success(success);
      return true;
    } catch (e) {
      toast.error(extractErrorMessage(e, failure));
      return false;
    } finally {
      await mutate();
      setBusy(false);
    }
  }

  function close() {
    setForm(null);
    setEditing(null);
  }

  async function save() {
    if (!form || problem) return;
    const body = formBody(form);
    const ok = await run(
      () =>
        editing
          ? adminApi.PATCH("/home-sections/{sectionId}", { params: { path: { sectionId: editing.id } }, body }).then(unwrap)
          : adminApi.POST("/home-sections", { body: { kind: form.kind, ...body } }).then(unwrap),
      editing ? "Section saved." : "Section added at the end.",
      "Could not save the section.",
    );
    if (ok) close();
  }

  async function move(from: number, to: number) {
    if (busy || to < 0 || to >= rows.length || from === to) return;
    const next = moved(rows, from, to);
    await mutate(next, { revalidate: false });
    await run(() => adminApi.PUT("/home-sections/order", { body: { ordered_ids: next.map((r) => r.id) } }).then(unwrap), null, "Could not save the order.");
  }

  function detail(s: HomeSection): React.ReactNode {
    if (s.kind === "collection") {
      const c = collections?.find((x) => x.id === s.collection_id);
      if (!c) return collections ? <span className="text-amber-800">Its collection was deleted. Choose another.</span> : null;
      return (
        <>
          <Link href={`/collections/${c.id}`} className="font-medium text-accent-700 hover:underline">
            {c.listing_count === 0 ? "Choose its listings" : `${c.listing_count} listing${c.listing_count === 1 ? "" : "s"}`}
          </Link>
          {c.listing_count === 0 && (s.auto_fill ? " · filled automatically until you do" : " · hidden until you do")}
        </>
      );
    }
    if (s.kind === "shoot_types")
      return (
        <>
          One photo tile per shoot type.{" "}
          <Link href="/catalog" className="font-medium text-accent-700 hover:underline">
            Set the photos in Catalog
          </Link>
        </>
      );
    return HOME_KINDS[s.kind].help;
  }

  return (
    <>
      <PageHeader
        title="Home screen"
        description="The sections people see first on the website, Android and iOS, in this order. Changes show within a minute or two, without an app update. A section with nothing to show is hidden."
        actions={
          manage && (
            <Button variant="primary" onClick={() => setForm(emptyForm("collection"))}>
              <Plus aria-hidden className="h-4 w-4" /> Add section
            </Button>
          )
        }
      />
      <HeroPhoto canEdit={manage} />
      {isLoading ? (
        <Skeleton className="h-96 w-full rounded-xl" />
      ) : error || !data ? (
        <ErrorState message={extractErrorMessage(error, "Failed to load the home screen.")} onRetry={() => mutate()} />
      ) : rows.length === 0 ? (
        <EmptyState title="No sections yet." description="Add one to fill the home screen." />
      ) : (
        <ol className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          {rows.map((s, i) => {
            const name = previewTitle(formFrom(s), BRAND_NAME);
            return (
              <li
                key={s.id}
                draggable={manage}
                onDragStart={() => setDrag(i)}
                onDragOver={(e) => drag !== null && e.preventDefault()}
                onDrop={() => {
                  if (drag !== null) void move(drag, i);
                  setDrag(null);
                }}
                onDragEnd={() => setDrag(null)}
                className={cn("flex flex-wrap items-center gap-3 px-4 py-3", drag === i && "opacity-50")}
              >
                {manage && <GripVertical aria-hidden className="hidden h-4 w-4 shrink-0 cursor-grab text-slate-300 sm:block" />}
                <span className="w-5 shrink-0 text-right text-xs text-slate-400">{i + 1}</span>
                <div className={cn("min-w-0 flex-1 basis-56", !s.is_enabled && "opacity-50")}>
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
                    {name} <Badge>{HOME_KINDS[s.kind].label}</Badge>
                    {s.layout === "grid" && <Badge>Two across</Badge>}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">{detail(s)}</p>
                </div>
                {manage && (
                  <div className="ml-auto flex items-center gap-1">
                    <Switch
                      checked={s.is_enabled}
                      disabled={busy}
                      label={s.is_enabled ? "Shown" : "Hidden"}
                      onChange={(v) =>
                        void run(
                          () => adminApi.PATCH("/home-sections/{sectionId}", { params: { path: { sectionId: s.id } }, body: { is_enabled: v } }).then(unwrap),
                          v ? `“${name}” is on the home screen.` : `“${name}” is hidden.`,
                          "Could not save.",
                        )
                      }
                    />
                    <button type="button" className={cn(ICON_BUTTON, "ml-2")} aria-label={`Move ${name} up`} disabled={busy || i === 0} onClick={() => void move(i, i - 1)}>
                      <ArrowUp aria-hidden className="h-4 w-4" />
                    </button>
                    <button type="button" className={ICON_BUTTON} aria-label={`Move ${name} down`} disabled={busy || i === rows.length - 1} onClick={() => void move(i, i + 1)}>
                      <ArrowDown aria-hidden className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      className={ICON_BUTTON}
                      aria-label={`Edit ${name}`}
                      onClick={() => {
                        setEditing(s);
                        setForm(formFrom(s));
                      }}
                    >
                      <Pencil aria-hidden className="h-4 w-4" />
                    </button>
                    <button type="button" className={ICON_BUTTON} aria-label={`Remove ${name}`} onClick={() => setDeleting(s)}>
                      <Trash2 aria-hidden className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      <Dialog open={form !== null} onOpenChange={(o) => !o && close()} title={editing ? "Edit section" : "Add section"} wide>
        {form && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            {!editing && (
              <SelectField label="What it shows" value={form.kind} onChange={(e) => setForm(emptyForm(e.target.value as HomeKind))}>
                {(Object.keys(HOME_KINDS) as HomeKind[]).map((k) => (
                  <option key={k} value={k}>
                    {HOME_KINDS[k].label}
                  </option>
                ))}
              </SelectField>
            )}
            <p className="text-sm text-slate-500">{HOME_KINDS[form.kind].help}</p>
            {form.kind === "collection" && (
              <>
                <SelectField
                  label="Collection"
                  value={form.collection_id}
                  onChange={(e) => {
                    const c = collections?.find((x) => x.id === e.target.value);
                    set({ collection_id: e.target.value, ...(form.title.trim() ? {} : { title: (c?.title ?? "").slice(0, 80) }) });
                  }}
                >
                  <option value="">Choose…</option>
                  {collections?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({c.listing_count})
                    </option>
                  ))}
                </SelectField>
                <p className="text-xs text-slate-500">
                  Need a new one?{" "}
                  <Link href="/collections?new=1" className="font-medium text-accent-700 hover:underline">
                    Create a collection
                  </Link>{" "}
                  first, then add it here.
                </p>
                <Switch checked={form.auto_fill} onChange={(v) => set({ auto_fill: v })} label="Fill automatically while empty" description="Until you pick listings, show good ones instead of hiding the section." />
              </>
            )}
            {form.kind === "city" && (
              <SelectField label="City" value={form.city} onChange={(e) => set({ city: e.target.value })}>
                <option value="">Choose…</option>
                {form.city && !places?.some((p) => p.name === form.city) && <option value={form.city}>{form.city}</option>}
                {places?.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name} ({p.listing_count})
                  </option>
                ))}
              </SelectField>
            )}
            {form.kind === "under_price" && <TextField label="Highest price (₹)" type="number" min={1} step={1} value={form.price} onChange={(e) => set({ price: e.target.value })} />}
            <TextField
              label="Title"
              value={form.title}
              maxLength={80}
              onChange={(e) => set({ title: e.target.value })}
              hint={`Shows as “${previewTitle(form, BRAND_NAME) || "…"}”. You can use {place}, {price}, {city} and {brand}.`}
            />
            <TextField label="Line under the title (optional)" value={form.subtitle} maxLength={160} onChange={(e) => set({ subtitle: e.target.value })} />
            {!(form.kind in TILE_KINDS) && (
              <SelectField label="Layout" value={form.layout} onChange={(e) => set({ layout: e.target.value as SectionForm["layout"] })}>
                <option value="row">One row, slides sideways</option>
                <option value="grid">Two across, scrolls down the page</option>
              </SelectField>
            )}
            {!(form.kind in TILE_KINDS) && form.layout === "grid" && (
              <p className="text-xs text-slate-500">Choose an even number of listings, like 8 or 10, so no line ends half empty.</p>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label={TILE_KINDS[form.kind] ?? "Listings to show"} type="number" min={1} max={20} value={form.item_limit} onChange={(e) => set({ item_limit: e.target.value })} />
              {(form.kind === "near" || form.nearby_only) && (
                <TextField label="“Near me” distance (km)" type="number" min={1} max={200} value={form.radius_km} onChange={(e) => set({ radius_km: e.target.value })} hint="A chosen city uses its own size from Catalog → Search places." />
              )}
            </div>
            {!["near", "city", "cities", "recently_viewed", "shoot_types", "space_types"].includes(form.kind) && (
              <Switch checked={form.nearby_only} onChange={(v) => set({ nearby_only: v })} label="Only around the chosen location" description="Off: listings from everywhere." />
            )}
            <div className="flex items-center justify-end gap-2">
              {problem && <span className="mr-auto text-xs text-slate-500">{problem}</span>}
              <Button type="button" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={busy || problem !== null}>
                {busy ? "Saving…" : editing ? "Save" : "Add section"}
              </Button>
            </div>
          </form>
        )}
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Remove this section?"
        description="It leaves the home screen everywhere. Its collection and listings are not affected. To bring it back later, hide it instead."
        danger
        busy={busy}
        confirmLabel="Remove section"
        onConfirm={async () => {
          if (!deleting) return;
          const ok = await run(() => adminApi.DELETE("/home-sections/{sectionId}", { params: { path: { sectionId: deleting.id } } }).then(unwrap), "Section removed.", "Could not remove the section.");
          if (ok) setDeleting(null);
        }}
      />
    </>
  );
}

/** The one photo behind the search box. Fixed, so phones and browsers keep it instead of loading a new one each time. */
function HeroPhoto({ canEdit }: { canEdit: boolean }) {
  const { data, mutate } = useSWR("/v1/admin/home-hero", () => adminApi.GET("/home-hero").then(unwrap<Hero>));
  if (!data) return <Skeleton className="mb-6 h-40 w-full rounded-xl" />;
  return (
    <section className="mb-6 flex flex-wrap gap-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="w-full sm:w-72">
        <CoverUploader
          noun="photo"
          coverUrl={data.image_url}
          canEdit={canEdit}
          presign={(body) => adminApi.POST("/home-hero/upload", { body }).then(unwrap)}
          complete={async (storage_key) => mutate(await adminApi.PUT("/home-hero", { body: { storage_key } }).then(unwrap<Hero>), { revalidate: false })}
          remove={async () => mutate(await adminApi.DELETE("/home-hero").then(unwrap<Hero>), { revalidate: false })}
        />
      </div>
      <div className="min-w-0 flex-1 basis-60 text-sm text-slate-500">
        <h2 className="font-semibold text-slate-900">Main photo</h2>
        <p className="mt-1">Sits behind the search box on the website, iPhone and Android. It stays the same until you change it here, so the home screen opens faster.</p>
        <p className="mt-2">Use a wide photo, at least 1600 pixels across. White words go on top, so evening and darker photos work best.</p>
      </div>
    </section>
  );
}
