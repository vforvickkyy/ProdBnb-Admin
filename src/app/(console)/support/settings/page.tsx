"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ErrorState, extractErrorMessage } from "@/components/ui/ErrorState";
import { TextAreaField, TextField } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { Switch } from "@/components/ui/Switch";
import { adminApi, unwrap } from "@/lib/api";
import { previewAutoReply } from "@/lib/support";
import type { components } from "@/types/admin-api";

type Settings = components["schemas"]["AdminSupportSettings"];
type Form = Omit<Settings, "updated_at">;

const KEY = "/v1/admin/support/settings";

export default function SupportSettingsPage() {
  const settings = useSWR(KEY, () => adminApi.GET("/support/settings").then(unwrap<Settings>));
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (settings.data && !form) {
      const d = settings.data;
      setForm({ hours_text: d.hours_text, reply_time_text: d.reply_time_text, auto_reply: d.auto_reply, support_email: d.support_email, chat_enabled: d.chat_enabled });
    }
  }, [settings.data, form]);

  async function save() {
    if (!form) return;
    setBusy(true);
    try {
      const saved = await adminApi
        .PATCH("/support/settings", {
          body: {
            hours_text: form.hours_text.trim(),
            reply_time_text: form.reply_time_text.trim(),
            auto_reply: form.auto_reply.trim(),
            support_email: form.support_email.trim(),
            chat_enabled: form.chat_enabled,
          },
        })
        .then(unwrap<Settings>);
      await settings.mutate(saved, { revalidate: false });
      toast.success("Support settings saved.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Could not save the settings."));
    } finally {
      setBusy(false);
    }
  }

  if (settings.error) return <ErrorState message={extractErrorMessage(settings.error, "Could not load the settings.")} onRetry={() => void settings.mutate()} />;

  const dirty =
    form !== null &&
    settings.data !== undefined &&
    (form.hours_text !== settings.data.hours_text ||
      form.reply_time_text !== settings.data.reply_time_text ||
      form.auto_reply !== settings.data.auto_reply ||
      form.support_email !== settings.data.support_email ||
      form.chat_enabled !== settings.data.chat_enabled);
  const valid =
    form !== null &&
    form.hours_text.trim() !== "" &&
    form.reply_time_text.trim() !== "" &&
    form.auto_reply.trim() !== "" &&
    /^\S+@\S+\.\S+$/.test(form.support_email.trim());

  return (
    <>
      <PageHeader
        title="Support settings"
        description="What the apps and website tell people about reaching you, and the first message every new chat gets."
        actions={
          <Button onClick={() => void save()} disabled={!dirty || !valid || busy}>
            {busy ? "Saving…" : "Save changes"}
          </Button>
        }
      />
      {!form ? (
        <Skeleton className="h-96 w-full rounded-xl" />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
          <div className="space-y-5">
            <Card title="Chat">
              <Switch
                checked={form.chat_enabled}
                onChange={(v) => setForm({ ...form, chat_enabled: v })}
                label="People can start new chats"
                description="Switch off during an outage or holiday. Help articles and the support email stay visible, and open chats keep working."
              />
            </Card>
            <Card title="What people see">
              <div className="space-y-4">
                <TextField label="Support hours" hint="Shown on the help page, e.g. “10am–7pm IST, every day”." value={form.hours_text} maxLength={120} onChange={(e) => setForm({ ...form, hours_text: e.target.value })} />
                <TextField label="Reply time" hint="The promise shown before someone starts a chat." value={form.reply_time_text} maxLength={120} onChange={(e) => setForm({ ...form, reply_time_text: e.target.value })} />
                <TextField label="Support email" hint="For people who aren't signed in, and in every support email." type="email" value={form.support_email} maxLength={200} onChange={(e) => setForm({ ...form, support_email: e.target.value })} />
              </div>
            </Card>
            <Card title="Automatic first reply">
              <TextAreaField
                label="Message"
                hint="Sent straight after someone starts a chat. {ref} becomes the chat number, {hours} the support hours."
                rows={5}
                maxLength={1000}
                value={form.auto_reply}
                onChange={(e) => setForm({ ...form, auto_reply: e.target.value })}
              />
            </Card>
          </div>
          <Card title="Preview" className="h-fit">
            <p className="text-xs text-slate-500">How the first reply reads in the app.</p>
            <div className="mt-3 rounded-2xl rounded-tl-sm bg-slate-100 px-3.5 py-2.5 text-[13px] leading-relaxed text-slate-800 dark:bg-slate-800 dark:text-slate-100">
              <p className="whitespace-pre-line">{previewAutoReply(form.auto_reply, form.hours_text)}</p>
            </div>
            <dl className="mt-4 space-y-2 text-[13px]">
              <div>
                <dt className="text-slate-500">Hours</dt>
                <dd className="text-slate-900">{form.hours_text}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Reply time</dt>
                <dd className="text-slate-900">{form.reply_time_text}</dd>
              </div>
            </dl>
          </Card>
        </div>
      )}
    </>
  );
}
