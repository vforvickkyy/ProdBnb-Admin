"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { Pencil, Plus, Star, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState, extractErrorMessage } from "@/components/ui/ErrorState";
import { SelectField, TextAreaField, TextField } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { SearchInput } from "@/components/ui/SearchInput";
import { Skeleton } from "@/components/ui/Skeleton";
import { Switch } from "@/components/ui/Switch";
import { adminApi, unwrap } from "@/lib/api";
import { cn } from "@/lib/cn";
import { relativeTime } from "@/lib/format";
import { AUDIENCE_LABELS, slugify, SUPPORT_ICONS } from "@/lib/support";
import type { components } from "@/types/admin-api";

type Category = components["schemas"]["AdminFaqCategory"];
type Article = components["schemas"]["AdminFaqArticle"];
type Audience = "all" | "booker" | "host";

interface CategoryDraft {
  id?: string;
  title: string;
  slug: string;
  description: string;
  icon: string;
  audience: Audience;
  sort_order: number;
  is_published: boolean;
}
interface ArticleDraft {
  id?: string;
  category_id: string;
  question: string;
  slug: string;
  answer: string;
  link_label: string;
  link_url: string;
  audience: Audience;
  is_popular: boolean;
  sort_order: number;
  is_published: boolean;
}

function CategoryDialog({ draft, onClose, onSaved }: { draft: CategoryDraft; onClose: () => void; onSaved: () => void }) {
  const [d, setD] = useState(draft);
  const [busy, setBusy] = useState(false);
  const isNew = !draft.id;

  async function save() {
    setBusy(true);
    const body = {
      title: d.title.trim(),
      slug: d.slug.trim(),
      description: d.description.trim() || null,
      icon: d.icon,
      audience: d.audience,
      sort_order: d.sort_order,
      is_published: d.is_published,
    };
    try {
      if (isNew) await adminApi.POST("/support/categories", { body }).then(unwrap);
      else await adminApi.PATCH("/support/categories/{id}", { params: { path: { id: d.id! } }, body }).then(unwrap);
      toast.success(isNew ? "Category added." : "Category saved.");
      onSaved();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Could not save the category."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={isNew ? "New category" : "Edit category"}>
      <div className="space-y-4">
        <TextField
          label="Title"
          value={d.title}
          maxLength={80}
          onChange={(e) => setD({ ...d, title: e.target.value, ...(isNew ? { slug: slugify(e.target.value) } : {}) })}
        />
        <TextField label="Address (slug)" value={d.slug} maxLength={80} onChange={(e) => setD({ ...d, slug: slugify(e.target.value) })} hint="Used in links. Lowercase and dashes." />
        <TextField label="Short description" value={d.description} maxLength={200} onChange={(e) => setD({ ...d, description: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <SelectField label="Icon" value={d.icon} onChange={(e) => setD({ ...d, icon: e.target.value })}>
            {SUPPORT_ICONS.map((i) => (
              <option key={i} value={i}>
                {i}
              </option>
            ))}
          </SelectField>
          <SelectField label="Shown to" value={d.audience} onChange={(e) => setD({ ...d, audience: e.target.value as Audience })}>
            {(Object.keys(AUDIENCE_LABELS) as Audience[]).map((a) => (
              <option key={a} value={a}>
                {AUDIENCE_LABELS[a]}
              </option>
            ))}
          </SelectField>
        </div>
        <TextField label="Order" type="number" min={0} value={d.sort_order} onChange={(e) => setD({ ...d, sort_order: Number(e.target.value) || 0 })} hint="Lower numbers come first." />
        <Switch checked={d.is_published} onChange={(v) => setD({ ...d, is_published: v })} label="Published" description="Hidden categories (and their articles) don't show in the apps or on the website." />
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

function ArticleDialog({ draft, categories, onClose, onSaved }: { draft: ArticleDraft; categories: Category[]; onClose: () => void; onSaved: () => void }) {
  const [d, setD] = useState(draft);
  const [busy, setBusy] = useState(false);
  const isNew = !draft.id;

  async function save() {
    setBusy(true);
    const body = {
      category_id: d.category_id,
      question: d.question.trim(),
      slug: d.slug.trim(),
      answer: d.answer.trim(),
      link_label: d.link_label.trim() || null,
      link_url: d.link_url.trim() || null,
      audience: d.audience,
      is_popular: d.is_popular,
      sort_order: d.sort_order,
      is_published: d.is_published,
    };
    try {
      if (isNew) await adminApi.POST("/support/articles", { body }).then(unwrap);
      else await adminApi.PATCH("/support/articles/{id}", { params: { path: { id: d.id! } }, body }).then(unwrap);
      toast.success(isNew ? "Article added." : "Article saved.");
      onSaved();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Could not save the article."));
    } finally {
      setBusy(false);
    }
  }

  const linkBroken = (d.link_label.trim() !== "") !== (d.link_url.trim() !== "");

  return (
    <Dialog open wide onOpenChange={(o) => !o && onClose()} title={isNew ? "New article" : "Edit article"}>
      <div className="space-y-4">
        <TextField
          label="Question"
          value={d.question}
          maxLength={200}
          onChange={(e) => setD({ ...d, question: e.target.value, ...(isNew ? { slug: slugify(e.target.value) } : {}) })}
        />
        <TextAreaField
          label="Answer"
          rows={8}
          maxLength={6000}
          value={d.answer}
          onChange={(e) => setD({ ...d, answer: e.target.value })}
          hint="Plain words. Leave an empty line to start a new paragraph. Don't mention fees."
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField label="Category" value={d.category_id} onChange={(e) => setD({ ...d, category_id: e.target.value })}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </SelectField>
          <SelectField label="Shown to" value={d.audience} onChange={(e) => setD({ ...d, audience: e.target.value as Audience })}>
            {(Object.keys(AUDIENCE_LABELS) as Audience[]).map((a) => (
              <option key={a} value={a}>
                {AUDIENCE_LABELS[a]}
              </option>
            ))}
          </SelectField>
          <TextField label="Link text (optional)" value={d.link_label} maxLength={60} onChange={(e) => setD({ ...d, link_label: e.target.value })} placeholder="Read the refund policy" />
          <TextField
            label="Link (optional)"
            value={d.link_url}
            maxLength={500}
            onChange={(e) => setD({ ...d, link_url: e.target.value })}
            placeholder="/refund-policy"
            error={linkBroken ? "Fill in both the link text and the link, or neither." : undefined}
          />
          <TextField label="Address (slug)" value={d.slug} maxLength={120} onChange={(e) => setD({ ...d, slug: slugify(e.target.value) })} />
          <TextField label="Order" type="number" min={0} value={d.sort_order} onChange={(e) => setD({ ...d, sort_order: Number(e.target.value) || 0 })} />
        </div>
        <Switch checked={d.is_popular} onChange={(v) => setD({ ...d, is_popular: v })} label="Popular" description="Shown on the front of the help centre." />
        <Switch checked={d.is_published} onChange={(v) => setD({ ...d, is_published: v })} label="Published" />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={busy || !d.question.trim() || !d.answer.trim() || !d.slug || !d.category_id || linkBroken}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export default function SupportArticlesPage() {
  const cats = useSWR("/v1/admin/support/categories", () => adminApi.GET("/support/categories").then(unwrap<Category[]>));
  const arts = useSWR("/v1/admin/support/articles", () => adminApi.GET("/support/articles").then(unwrap<Article[]>));
  const [selected, setSelected] = useState<string | "all">("all");
  const [search, setSearch] = useState("");
  const [catDraft, setCatDraft] = useState<CategoryDraft | null>(null);
  const [artDraft, setArtDraft] = useState<ArticleDraft | null>(null);
  const [deleting, setDeleting] = useState<{ kind: "category" | "article"; id: string; title: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const categories = cats.data ?? [];
  const articles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (arts.data ?? [])
      .filter((a) => selected === "all" || a.category_id === selected)
      .filter((a) => !q || a.question.toLowerCase().includes(q) || a.answer.toLowerCase().includes(q));
  }, [arts.data, selected, search]);
  const catTitle = (id: string) => categories.find((c) => c.id === id)?.title ?? "";

  function refresh() {
    void cats.mutate();
    void arts.mutate();
  }

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    try {
      if (deleting.kind === "category") await adminApi.DELETE("/support/categories/{id}", { params: { path: { id: deleting.id } } }).then(unwrap);
      else await adminApi.DELETE("/support/articles/{id}", { params: { path: { id: deleting.id } } }).then(unwrap);
      toast.success("Deleted.");
      if (deleting.kind === "category") setSelected("all");
      setDeleting(null);
      refresh();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Could not delete."));
    } finally {
      setBusy(false);
    }
  }

  function newArticle() {
    setArtDraft({
      category_id: selected !== "all" ? selected : categories[0]?.id ?? "",
      question: "",
      slug: "",
      answer: "",
      link_label: "",
      link_url: "",
      audience: (categories.find((c) => c.id === selected)?.audience as Audience | undefined) ?? "all",
      is_popular: false,
      sort_order: 100,
      is_published: true,
    });
  }

  if (cats.error || arts.error) return <ErrorState message={extractErrorMessage(cats.error ?? arts.error, "Could not load the help centre.")} onRetry={refresh} />;

  const selectedCat = categories.find((c) => c.id === selected);

  return (
    <>
      <PageHeader
        title="FAQ articles"
        description="The help centre in the apps and on the website. Everyone can read it, signed in or not. Bookers see booker and everyone articles; hosts see host and everyone."
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => setCatDraft({ title: "", slug: "", description: "", icon: "help", audience: "all", sort_order: 100, is_published: true })}
            >
              <Plus aria-hidden className="mr-1 h-4 w-4" /> Category
            </Button>
            <Button onClick={newArticle} disabled={categories.length === 0}>
              <Plus aria-hidden className="mr-1 h-4 w-4" /> Article
            </Button>
          </>
        }
      />

      {cats.isLoading || arts.isLoading ? (
        <Skeleton className="h-96 w-full rounded-xl" />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
          <Card className="h-fit p-2">
            <nav aria-label="Categories" className="space-y-0.5">
              <button
                type="button"
                onClick={() => setSelected("all")}
                className={cn("flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm", selected === "all" ? "bg-slate-100 font-medium text-slate-900" : "text-slate-600 hover:bg-slate-50")}
              >
                All articles <span className="text-xs text-slate-400">{arts.data?.length ?? 0}</span>
              </button>
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelected(c.id)}
                  className={cn("flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm", selected === c.id ? "bg-slate-100 font-medium text-slate-900" : "text-slate-600 hover:bg-slate-50")}
                >
                  <span className={cn("truncate", !c.is_published && "text-slate-400 line-through")}>{c.title}</span>
                  <span className="text-xs text-slate-400">{(arts.data ?? []).filter((a) => a.category_id === c.id).length}</span>
                </button>
              ))}
            </nav>
          </Card>

          <div className="space-y-4">
            {selectedCat && (
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-semibold text-slate-900">{selectedCat.title}</h2>
                      <Badge>{AUDIENCE_LABELS[selectedCat.audience]}</Badge>
                      {!selectedCat.is_published && <Badge tone="warning">Hidden</Badge>}
                    </div>
                    {selectedCat.description && <p className="mt-1 text-sm text-slate-500">{selectedCat.description}</p>}
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="ghost"
                      onClick={() =>
                        setCatDraft({
                          id: selectedCat.id,
                          title: selectedCat.title,
                          slug: selectedCat.slug,
                          description: selectedCat.description ?? "",
                          icon: selectedCat.icon,
                          audience: selectedCat.audience,
                          sort_order: selectedCat.sort_order,
                          is_published: selectedCat.is_published,
                        })
                      }
                    >
                      <Pencil aria-hidden className="mr-1 h-4 w-4" /> Edit
                    </Button>
                    <Button variant="ghost" onClick={() => setDeleting({ kind: "category", id: selectedCat.id, title: selectedCat.title })}>
                      <Trash2 aria-hidden className="mr-1 h-4 w-4" /> Delete
                    </Button>
                  </div>
                </div>
              </Card>
            )}

            <SearchInput label="Search articles" value={search} onChange={setSearch} placeholder="Search questions and answers…" />

            {articles.length === 0 ? (
              <EmptyState title="No articles here" description={search ? "Try other words." : "Add the first one with the Article button."} />
            ) : (
              <Card className="p-0">
                <ul>
                  {articles.map((a) => (
                    <li key={a.id} className="flex flex-col gap-2 border-b border-slate-100 px-4 py-3.5 last:border-b-0 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={cn("text-sm font-medium", a.is_published ? "text-slate-900" : "text-slate-400")}>{a.question}</span>
                          {a.is_popular && (
                            <Badge tone="info">
                              <Star aria-hidden className="mr-0.5 inline h-3 w-3" /> Popular
                            </Badge>
                          )}
                          {!a.is_published && <Badge tone="warning">Hidden</Badge>}
                          <Badge>{AUDIENCE_LABELS[a.audience]}</Badge>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[13px] text-slate-500">{a.answer}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                          {selected === "all" && <span>{catTitle(a.category_id)}</span>}
                          <span className="inline-flex items-center gap-1" title="Found it helpful">
                            <ThumbsUp aria-hidden className="h-3 w-3" /> {a.helpful_yes}
                          </span>
                          <span className="inline-flex items-center gap-1" title="Didn't help">
                            <ThumbsDown aria-hidden className="h-3 w-3" /> {a.helpful_no}
                          </span>
                          <span>Edited {relativeTime(a.updated_at)}</span>
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <Button
                          variant="ghost"
                          onClick={() =>
                            setArtDraft({
                              id: a.id,
                              category_id: a.category_id,
                              question: a.question,
                              slug: a.slug,
                              answer: a.answer,
                              link_label: a.link_label ?? "",
                              link_url: a.link_url ?? "",
                              audience: a.audience,
                              is_popular: a.is_popular,
                              sort_order: a.sort_order,
                              is_published: a.is_published,
                            })
                          }
                          aria-label={`Edit ${a.question}`}
                        >
                          <Pencil aria-hidden className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" onClick={() => setDeleting({ kind: "article", id: a.id, title: a.question })} aria-label={`Delete ${a.question}`}>
                          <Trash2 aria-hidden className="h-4 w-4" />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        </div>
      )}

      {catDraft && <CategoryDialog draft={catDraft} onClose={() => setCatDraft(null)} onSaved={() => { setCatDraft(null); refresh(); }} />}
      {artDraft && <ArticleDialog draft={artDraft} categories={categories} onClose={() => setArtDraft(null)} onSaved={() => { setArtDraft(null); refresh(); }} />}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={deleting?.kind === "category" ? "Delete this category?" : "Delete this article?"}
        description={
          deleting?.kind === "category"
            ? `“${deleting.title}” can only be deleted once it has no articles. To hide it instead, edit it and switch off Published.`
            : `“${deleting?.title ?? ""}” is removed from the help centre straight away. To hide it for now, switch off Published instead.`
        }
        confirmLabel="Delete"
        danger
        busy={busy}
        onConfirm={() => void confirmDelete()}
      />
    </>
  );
}
