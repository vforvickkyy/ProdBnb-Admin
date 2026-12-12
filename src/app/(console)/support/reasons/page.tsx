"use client";

import { useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ChipSelect } from "@/components/ui/ChipSelect";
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
import { AUDIENCE_LABELS, BOOKING_STEP_LABELS, slugify, SUPPORT_ICONS } from "@/lib/support";
import type { components } from "@/types/admin-api";

type Topic = components["schemas"]["AdminSupportTopic"];
type Article = components["schemas"]["AdminFaqArticle"];
type Audience = "all" | "booker" | "host";
type BookingStep = "none" | "optional" | "required";

interface Draft {
  id?: string;
  title: string;
  slug: string;
  description: string;
  icon: string;
  audience: Audience;
  booking: BookingStep;
  priority: "normal" | "urgent";
  suggested_article_ids: string[];
  sort_order: number;
  is_active: boolean;
}

function ReasonDialog({ draft, articles, onClose, onSaved }: { draft: Draft; articles: Article[]; onClose: () => void; onSaved: () => void }) {
  const [d, setD] = useState(draft);
  const [busy, setBusy] = useState(false);
  const isNew = !draft.id;

  async function save() {
    setBusy(true);
    const body = {
      title: d.title.trim(),
      slug: d.slug,
      description: d.description.trim() || null,
      icon: d.icon,
      audience: d.audience,
      booking: d.booking,
      priority: d.priority,
      suggested_article_ids: d.suggested_article_ids,
      sort_order: d.sort_order,
      is_active: d.is_active,
    };
    try {
      if (isNew) await adminApi.POST("/support/topics", { body }).then(unwrap);
      else await adminApi.PATCH("/support/topics/{id}", { params: { path: { id: d.id! } }, body }).then(unwrap);
      toast.success(isNew ? "Reason added." : "Reason saved.");
      onSaved();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Could not save the reason."));
    } finally {
      setBusy(false);
    }
  }

  const fitting = articles.filter((a) => d.audience === "all" || a.audience === "all" || a.audience === d.audience);

  return (
    <Dialog open wide onOpenChange={(o) => !o && onClose()} title={isNew ? "New contact reason" : "Edit contact reason"}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label="Title"
            value={d.title}
            maxLength={80}
            onChange={(e) => setD({ ...d, title: e.target.value, ...(isNew ? { slug: slugify(e.target.value) } : {}) })}
          />
          <TextField label="Short description" value={d.description} maxLength={200} onChange={(e) => setD({ ...d, description: e.target.value })} />
          <SelectField label="Shown to" value={d.audience} onChange={(e) => setD({ ...d, audience: e.target.value as Audience })}>
            {(Object.keys(AUDIENCE_LABELS) as Audience[]).map((a) => (
              <option key={a} value={a}>
                {AUDIENCE_LABELS[a]}
              </option>
            ))}
          </SelectField>
          <SelectField label="Booking step" value={d.booking} onChange={(e) => setD({ ...d, booking: e.target.value as BookingStep })}>
            {(Object.keys(BOOKING_STEP_LABELS) as BookingStep[]).map((b) => (
              <option key={b} value={b}>
                {BOOKING_STEP_LABELS[b]}
              </option>
            ))}
          </SelectField>
          <SelectField label="Priority" value={d.priority} onChange={(e) => setD({ ...d, priority: e.target.value as "normal" | "urgent" })}>
            <option value="normal">Normal</option>
            <option value="urgent">Urgent (top of the inbox)</option>
          </SelectField>
          <SelectField label="Icon" value={d.icon} onChange={(e) => setD({ ...d, icon: e.target.value })}>
            {SUPPORT_ICONS.map((i) => (
              <option key={i} value={i}>
                {i}
              </option>
            ))}
          </SelectField>
          <TextField label="Address (slug)" value={d.slug} maxLength={80} onChange={(e) => setD({ ...d, slug: slugify(e.target.value) })} />
          <TextField label="Order" type="number" min={0} value={d.sort_order} onChange={(e) => setD({ ...d, sort_order: Number(e.target.value) || 0 })} />
        </div>
        <ChipSelect
          label="Articles to suggest first"
          options={fitting.map((a) => ({ id: a.id, name: a.question }))}
          selected={d.suggested_article_ids}
          max={5}
          onChange={(ids: string[]) => setD({ ...d, suggested_article_ids: ids.slice(0, 5) })}
        />
        <Switch checked={d.is_active} onChange={(v) => setD({ ...d, is_active: v })} label="Active" description="Inactive reasons can't be picked for new chats. Old chats keep theirs." />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={busy || !d.title.trim() || !d.slug}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export default function SupportReasonsPage() {
  const topics = useSWR("/v1/admin/support/topics", () => adminApi.GET("/support/topics").then(unwrap<Topic[]>));
  const articles = useSWR("/v1/admin/support/articles", () => adminApi.GET("/support/articles").then(unwrap<Article[]>));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState<Topic | null>(null);
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await adminApi.DELETE("/support/topics/{id}", { params: { path: { id: deleting.id } } }).then(unwrap);
      toast.success("Reason deleted.");
      setDeleting(null);
      void topics.mutate();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Could not delete the reason."));
    } finally {
      setBusy(false);
    }
  }

  if (topics.error) return <ErrorState message={extractErrorMessage(topics.error, "Could not load the reasons.")} onRetry={() => void topics.mutate()} />;

  const groups: { label: string; items: Topic[] }[] = [
    { label: "Bookers", items: (topics.data ?? []).filter((t) => t.audience === "booker") },
    { label: "Hosts", items: (topics.data ?? []).filter((t) => t.audience === "host") },
    { label: "Everyone", items: (topics.data ?? []).filter((t) => t.audience === "all") },
  ];

  return (
    <>
      <PageHeader
        title="Contact reasons"
        description="What people pick before they start a chat. Each reason can ask for a booking, jump to the top of the inbox (urgent), and suggest a few articles that might answer the question straight away."
        actions={
          <Button
            onClick={() =>
              setDraft({
                title: "",
                slug: "",
                description: "",
                icon: "help",
                audience: "booker",
                booking: "optional",
                priority: "normal",
                suggested_article_ids: [],
                sort_order: 100,
                is_active: true,
              })
            }
          >
            <Plus aria-hidden className="mr-1 h-4 w-4" /> Reason
          </Button>
        }
      />
      {topics.isLoading ? (
        <Skeleton className="h-96 w-full rounded-xl" />
      ) : (topics.data ?? []).length === 0 ? (
        <EmptyState title="No reasons yet" description="Add at least one so people can start a chat." />
      ) : (
        <div className="space-y-5">
          {groups
            .filter((g) => g.items.length > 0)
            .map((g) => (
              <Card key={g.label} title={g.label} className="p-0 [&>div]:px-5 [&>div]:pt-5">
                <ul>
                  {g.items.map((t) => (
                    <li key={t.id} className="flex flex-col gap-2 border-t border-slate-100 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={cn("text-sm font-medium", t.is_active ? "text-slate-900" : "text-slate-400 line-through")}>{t.title}</span>
                          {t.priority === "urgent" && <Badge tone="danger">Urgent</Badge>}
                          <Badge>{BOOKING_STEP_LABELS[t.booking]}</Badge>
                          {!t.is_active && <Badge tone="warning">Inactive</Badge>}
                        </div>
                        {t.description && <p className="mt-0.5 text-[13px] text-slate-500">{t.description}</p>}
                        <p className="mt-0.5 text-xs text-slate-400">
                          {t.suggested_article_ids.length} suggested article{t.suggested_article_ids.length === 1 ? "" : "s"}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <Button
                          variant="ghost"
                          aria-label={`Edit ${t.title}`}
                          onClick={() =>
                            setDraft({
                              id: t.id,
                              title: t.title,
                              slug: t.slug,
                              description: t.description ?? "",
                              icon: t.icon,
                              audience: t.audience,
                              booking: t.booking,
                              priority: t.priority,
                              suggested_article_ids: t.suggested_article_ids,
                              sort_order: t.sort_order,
                              is_active: t.is_active,
                            })
                          }
                        >
                          <Pencil aria-hidden className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" aria-label={`Delete ${t.title}`} onClick={() => setDeleting(t)}>
                          <Trash2 aria-hidden className="h-4 w-4" />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
        </div>
      )}
      {draft && (
        <ReasonDialog
          draft={draft}
          articles={articles.data ?? []}
          onClose={() => setDraft(null)}
          onSaved={() => {
            setDraft(null);
            void topics.mutate();
          }}
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this reason?"
        description={`“${deleting?.title ?? ""}” disappears from the contact form. Chats that used it keep its name. To hide it for now, switch off Active instead.`}
        confirmLabel="Delete"
        danger
        busy={busy}
        onConfirm={() => void remove()}
      />
    </>
  );
}
