"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { BarChart3, ShieldCheck } from "lucide-react";
import { Guide } from "@/components/messaging/ChannelCard";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorState, extractErrorMessage } from "@/components/ui/ErrorState";
import { SelectField, TextField } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { Switch } from "@/components/ui/Switch";
import { adminApi, unwrap } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useAdminMe } from "@/lib/useAdminMe";
import type { components } from "@/types/admin-api";

type Integration = components["schemas"]["SiteIntegrationStatus"];
type Host = "https://us.i.posthog.com" | "https://eu.i.posthog.com";

const PROJECT_KEY = /^phc_[0-9A-Za-z]{20,80}$/;
const PERSONAL_KEY = /^phx_[0-9A-Za-z]{20,80}$/;
const REPLAY_RATES = [0, 0.05, 0.1, 0.25, 0.5, 1];

/**
 * PostHog product analytics (Website → Analytics). The project key only lets a client *send*
 * events, so the website and apps receive it; the personal API key can read everything in PostHog,
 * so it is written once into the backend's vault and never shown again -- not even to admins.
 */
export default function AnalyticsPage() {
  const { can } = useAdminMe();
  const canManage = can("site.manage");
  const integrations = useSWR("/v1/admin/site/integrations", () => adminApi.GET("/site/integrations").then(unwrap<Integration[]>));
  const posthog = integrations.data?.find((i) => i.provider === "posthog");
  const connected = Boolean(posthog?.connected);
  const config = (posthog?.config ?? {}) as {
    project_key_preview?: string | null;
    host?: Host | null;
    project_id?: string | null;
    capture_enabled?: boolean;
    web_replay_sample_rate?: number;
    app_replay_enabled?: boolean;
  };

  const [projectKey, setProjectKey] = useState("");
  const [personalKey, setPersonalKey] = useState("");
  const [host, setHost] = useState<Host>("https://us.i.posthog.com");
  const [projectId, setProjectId] = useState("");
  const [captureEnabled, setCaptureEnabled] = useState(true);
  const [webReplay, setWebReplay] = useState(0.1);
  const [appReplay, setAppReplay] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  // Start the form from what is stored, so changing one setting doesn't reset the others.
  useEffect(() => {
    if (!posthog?.connected) return;
    setHost(config.host ?? "https://us.i.posthog.com");
    setProjectId(config.project_id ?? "");
    setCaptureEnabled(config.capture_enabled !== false);
    setWebReplay(config.web_replay_sample_rate ?? 0);
    setAppReplay(config.app_replay_enabled === true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posthog?.updated_at]);

  const projectKeyError = projectKey.trim() && !PROJECT_KEY.test(projectKey.trim()) ? "Project API keys start with phc_." : undefined;
  const personalKeyError = personalKey.trim() && !PERSONAL_KEY.test(personalKey.trim()) ? "Personal API keys start with phx_." : undefined;
  const projectIdError = projectId.trim() && !/^\d{1,12}$/.test(projectId.trim()) ? "The project ID is a number, e.g. 123456." : undefined;
  const canSave = (connected || PROJECT_KEY.test(projectKey.trim())) && !projectKeyError && !personalKeyError && !projectIdError;

  async function save() {
    setBusy("save");
    try {
      await adminApi
        .PUT("/site/integrations/posthog", {
          body: {
            ...(projectKey.trim() ? { project_key: projectKey.trim() } : {}),
            ...(personalKey.trim() ? { personal_api_key: personalKey.trim() } : {}),
            host,
            project_id: projectId.trim() || null,
            capture_enabled: captureEnabled,
            web_replay_sample_rate: webReplay,
            app_replay_enabled: appReplay,
          },
        })
        .then(unwrap);
      toast.success(connected ? "Analytics settings saved." : "PostHog connected. The website and apps pick it up within a minute.");
      setProjectKey("");
      setPersonalKey("");
      await integrations.mutate();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Could not save."));
    } finally {
      setBusy(null);
    }
  }

  async function test() {
    setBusy("test");
    try {
      const result = await adminApi.POST("/site/integrations/{provider}/test", { params: { path: { provider: "posthog" } } }).then(unwrap<{ ok: boolean; detail: string }>);
      (result.ok ? toast.success : toast.error)(result.detail);
      await integrations.mutate();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Test failed."));
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    setBusy("remove");
    try {
      await adminApi.DELETE("/site/integrations/{provider}", { params: { path: { provider: "posthog" } } }).then(unwrap);
      toast.success("PostHog disconnected. The website and apps stop sending data.");
      setConfirmRemove(false);
      await integrations.mutate();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Could not disconnect."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader
        title="Analytics"
        description="PostHog shows how people use the website and apps: where they drop off before booking, which searches find nothing, and screen recordings of real visits. Keys are kept on the backend; the website and apps only receive the send-only project key."
      />
      {integrations.isLoading ? (
        <Skeleton className="h-72 w-full rounded-xl" />
      ) : integrations.error ? (
        <ErrorState message={extractErrorMessage(integrations.error, "Failed to load.")} onRetry={() => integrations.mutate()} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <Card
              title={
                <span className="flex items-center gap-2">
                  <BarChart3 aria-hidden className="h-4 w-4 text-slate-400" /> Status
                </span>
              }
              actions={
                !connected ? (
                  <Badge dot>Not connected</Badge>
                ) : config.capture_enabled === false ? (
                  <Badge tone="warning" dot>
                    Paused
                  </Badge>
                ) : (
                  <Badge tone="success" dot>
                    Collecting
                  </Badge>
                )
              }
            >
              {connected && posthog ? (
                <>
                  <dl className="grid gap-x-6 gap-y-3 text-[13px] sm:grid-cols-3">
                    <div>
                      <dt className="text-slate-500">Project key</dt>
                      <dd className="font-mono text-slate-900">{config.project_key_preview ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Region</dt>
                      <dd className="text-slate-900">{config.host?.includes("eu.") ? "EU cloud" : "US cloud"}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Project ID</dt>
                      <dd className="font-mono text-slate-900">{config.project_id ?? "Not set"}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Personal API key</dt>
                      <dd className="text-slate-900">{posthog.has_secret ? "Set · hidden" : "Not set"}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Website recordings</dt>
                      <dd className="text-slate-900">{rateLabel(config.web_replay_sample_rate ?? 0)}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">App recordings</dt>
                      <dd className="text-slate-900">{config.app_replay_enabled ? "On" : "Off"}</dd>
                    </div>
                  </dl>
                  {posthog.last_tested_at && (
                    <p className="mt-4 text-xs text-slate-500">
                      Last test {formatDateTime(posthog.last_tested_at)}: {posthog.last_test_ok ? "passed" : `failed — ${posthog.last_test_error ?? ""}`}
                    </p>
                  )}
                  {canManage && (
                    <div className="mt-4 flex gap-2">
                      <Button size="sm" disabled={busy !== null} onClick={test}>
                        {busy === "test" ? "Testing…" : "Test connection"}
                      </Button>
                      <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => setConfirmRemove(true)}>
                        Disconnect
                      </Button>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-sm text-slate-500">Nothing is collected until a project key is added here. The website and apps work the same either way.</p>
              )}
            </Card>

            {canManage ? (
              <Card title={connected ? "Settings" : "Connect PostHog"}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    className="sm:col-span-2"
                    label={connected ? "Project API key (leave empty to keep)" : "Project API key"}
                    value={projectKey}
                    onChange={(e) => setProjectKey(e.target.value)}
                    placeholder="phc_…"
                    autoComplete="off"
                    spellCheck={false}
                    error={projectKeyError}
                    hint="Send-only: it lets a browser or app add events, never read them. PostHog → Project settings → Project API key."
                  />
                  <SelectField label="Region" value={host} onChange={(e) => setHost(e.target.value as Host)}>
                    <option value="https://us.i.posthog.com">US cloud (us.posthog.com)</option>
                    <option value="https://eu.i.posthog.com">EU cloud (eu.posthog.com)</option>
                  </SelectField>
                  <TextField
                    label="Project ID (optional)"
                    value={projectId}
                    onChange={(e) => setProjectId(e.target.value)}
                    placeholder="e.g. 123456"
                    inputMode="numeric"
                    error={projectIdError}
                    hint="Project settings → Project ID. Lets Test check the personal key."
                  />
                  <TextField
                    className="sm:col-span-2"
                    label={posthog?.has_secret ? "Personal API key (leave empty to keep)" : "Personal API key (optional)"}
                    type="password"
                    autoComplete="off"
                    value={personalKey}
                    onChange={(e) => setPersonalKey(e.target.value)}
                    placeholder="phx_…"
                    error={personalKeyError}
                    hint="Can read your PostHog data, so it is stored encrypted on the backend and never shown again. Give it read-only scopes."
                  />
                </div>

                <div className="mt-6 space-y-4 border-t border-slate-200 pt-5">
                  <Switch
                    checked={captureEnabled}
                    onChange={setCaptureEnabled}
                    label="Collect analytics"
                    description="Switch off to pause everything at once without removing the keys."
                  />
                  <SelectField
                    label="Record website visits"
                    value={String(webReplay)}
                    onChange={(e) => setWebReplay(Number(e.target.value))}
                    className="max-w-xs"
                  >
                    {REPLAY_RATES.map((rate) => (
                      <option key={rate} value={rate}>
                        {rateLabel(rate)}
                      </option>
                    ))}
                  </SelectField>
                  <Switch
                    checked={appReplay}
                    onChange={setAppReplay}
                    label="Record screens in the iPhone and Android apps"
                    description="Uses more of PostHog's free allowance. Typed text and payment screens are always hidden."
                  />
                </div>

                <div className="mt-5 flex justify-end">
                  <Button variant="primary" disabled={busy !== null || !canSave} onClick={save}>
                    {busy === "save" ? "Saving…" : connected ? "Save settings" : "Connect"}
                  </Button>
                </div>
              </Card>
            ) : (
              <p className="text-sm text-slate-500">Only a super admin can change the analytics keys.</p>
            )}

            <Card
              title={
                <span className="flex items-center gap-2">
                  <ShieldCheck aria-hidden className="h-4 w-4 text-slate-400" /> What is never sent
                </span>
              }
            >
              <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">
                <li>Names, emails, phone numbers and messages. People are identified by their account ID only.</li>
                <li>Anything typed into a form: recordings show those fields blanked out.</li>
                <li>Checkout and payment screens are never recorded.</li>
                <li>Visitors who switch off &ldquo;Share usage data&rdquo; in their settings send nothing at all.</li>
              </ul>
            </Card>
          </div>

          <div className="space-y-6">
            <Guide
              title="Set it up in PostHog"
              steps={[
                <>
                  In <span className="font-medium">us.posthog.com</span>, make two projects: <strong>Staging</strong> and <strong>Production</strong>. Each
                  admin console (staging and live) gets its own project&apos;s keys, so test data never mixes with real data.
                </>,
                <>
                  Project settings → copy the <strong>Project API key</strong> (starts with <span className="font-mono">phc_</span>) and the{" "}
                  <strong>Project ID</strong>. Paste both here.
                </>,
                <>
                  Optional: your avatar → Personal API keys → Create, scope it to this project with <strong>read</strong> access only. Paste it as
                  the Personal API key (starts with <span className="font-mono">phx_</span>).
                </>,
                <>
                  Organization settings → Billing: set a <strong>spending limit</strong> (e.g. $0 to stay inside the free allowance).
                </>,
                <>Press Connect, then Test connection. Visits appear in PostHog&apos;s Activity tab within a minute.</>,
              ]}
            />
          </div>
        </div>
      )}
      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title="Disconnect PostHog?"
        description="The website and apps stop sending analytics straight away. The personal API key is deleted from the vault. Data already in PostHog stays there."
        danger
        busy={busy === "remove"}
        confirmLabel="Disconnect"
        onConfirm={remove}
      />
    </>
  );
}

function rateLabel(rate: number): string {
  if (rate === 0) return "Off";
  if (rate === 1) return "Every visit";
  return `${Math.round(rate * 100)}% of visits`;
}
