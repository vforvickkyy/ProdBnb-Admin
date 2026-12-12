"use client";

import { useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState, extractErrorMessage } from "@/components/ui/ErrorState";
import { TextAreaField, TextField } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { adminApi, unwrap } from "@/lib/api";
import type { components } from "@/types/admin-api";

type SavedReply = components["schemas"]["AdminSupportSavedReply"];

interface Draft {
  id?: string;
  title: string;
  body: string;
}

function ReplyDialog({ draft, onClose, onSaved }: { draft: Draft; onClose: () => void; onSaved: () => void }) {
  const [d, setD] = useState(draft);
  const [busy, setBusy] = useState(false);
  const isNew = !draft.id;

  async function save() {
    setBusy(true);
    const body = { title: d.title.trim(), body: d.body.trim() };
    try {
      if (isNew) await adminApi.POST("/support/saved-replies", { body }).then(unwrap);
      else await adminApi.PATCH("/support/saved-replies/{id}", { params: { path: { id: d.id! } }, body }).then(unwrap);
      toast.success(isNew ? "Saved reply added." : "Saved reply updated.");
      onSaved();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Could not save the reply."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open wide onOpenChange={(o) => !o && onClose()} title={isNew ? "New saved reply" : "Edit saved reply"}>
      <div className="space-y-4">
        <TextField label="Name" hint="Only the team sees this." value={d.title} maxLength={80} onChange={(e) => setD({ ...d, title: e.target.value })} />
        <TextAreaField
          label="Message"
          hint="Write {name} where the customer's first name should go."
          rows={8}
          maxLength={4000}
          value={d.body}
          onChange={(e) => setD({ ...d, body: e.target.value })}
        />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={busy || !d.title.trim() || !d.body.trim()}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export default function SavedRepliesPage() {
  const replies = useSWR("/v1/admin/support/saved-replies", () => adminApi.GET("/support/saved-replies").then(unwrap<SavedReply[]>));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState<SavedReply | null>(null);
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await adminApi.DELETE("/support/saved-replies/{id}", { params: { path: { id: deleting.id } } }).then(unwrap);
      toast.success("Saved reply deleted.");
      setDeleting(null);
      void replies.mutate();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Could not delete the reply."));
    } finally {
      setBusy(false);
    }
  }

  if (replies.error) return <ErrorState message={extractErrorMessage(replies.error, "Could not load saved replies.")} onRetry={() => void replies.mutate()} />;

  return (
    <>
      <PageHeader
        title="Saved replies"
        description="Answers you send often. Pick one from the chat composer, check it, then send. {name} becomes the customer's first name."
        actions={
          <Button onClick={() => setDraft({ title: "", body: "" })}>
            <Plus aria-hidden className="mr-1 h-4 w-4" /> Saved reply
          </Button>
        }
      />
      {replies.isLoading ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : (replies.data ?? []).length === 0 ? (
        <EmptyState title="No saved replies yet" description="Add the answers you type most, like refund timelines or how to reschedule." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {(replies.data ?? []).map((r) => (
            <Card key={r.id} className="flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">{r.title}</h3>
                <div className="-mr-2 -mt-1 flex shrink-0">
                  <Button variant="ghost" aria-label={`Edit ${r.title}`} onClick={() => setDraft({ id: r.id, title: r.title, body: r.body })}>
                    <Pencil aria-hidden className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" aria-label={`Delete ${r.title}`} onClick={() => setDeleting(r)}>
                    <Trash2 aria-hidden className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <p className="mt-2 line-clamp-5 whitespace-pre-line text-[13px] text-slate-600">{r.body}</p>
            </Card>
          ))}
        </div>
      )}
      {draft && (
        <ReplyDialog
          draft={draft}
          onClose={() => setDraft(null)}
          onSaved={() => {
            setDraft(null);
            void replies.mutate();
          }}
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this saved reply?"
        description={`“${deleting?.title ?? ""}” will no longer be offered in the composer.`}
        confirmLabel="Delete"
        danger
        busy={busy}
        onConfirm={() => void remove()}
      />
    </>
  );
}
