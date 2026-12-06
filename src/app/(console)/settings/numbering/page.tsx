"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ErrorState, extractErrorMessage } from "@/components/ui/ErrorState";
import { SelectField, TextField } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { adminApi, unwrap } from "@/lib/api";
import { previewNumber } from "@/lib/numbering";
import { useAdminMe } from "@/lib/useAdminMe";
import type { components } from "@/types/admin-api";

type Numbering = components["schemas"]["NumberingSettings"];
type Series = Numbering["documents"][number];
type Reset = Series["reset"];

const RESET_LABEL: Record<Reset, string> = {
  financial_year: "Every financial year (1 April)",
  calendar_year: "Every calendar year (1 January)",
  never: "Never (one running number)",
};

function SeriesCard({ series, canManage, onSaved }: { series: Series; canManage: boolean; onSaved: (n: Numbering) => void }) {
  const [prefix, setPrefix] = useState(series.prefix);
  const [pattern, setPattern] = useState(series.pattern);
  const [reset, setReset] = useState<Reset>(series.reset);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setPrefix(series.prefix);
    setPattern(series.pattern);
    setReset(series.reset);
  }, [series]);
  const dirty = prefix !== series.prefix || pattern !== series.pattern || reset !== series.reset;
  const preview = previewNumber(pattern, prefix.toUpperCase(), new Date(), 1);
  const gstLimited = series.kind !== "receipt";

  async function save() {
    setBusy(true);
    try {
      const next = await adminApi.PATCH("/numbering", { body: { documents: [{ kind: series.kind, prefix, pattern, reset }] } }).then(unwrap<Numbering>);
      onSaved(next);
      toast.success(`${series.label} numbering saved.`);
    } catch (e) {
      toast.error(extractErrorMessage(e, "Couldn't save."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card
      title={series.label}
      description={
        series.kind === "invoice"
          ? "Issued when a booking is confirmed and paid."
          : series.kind === "receipt"
            ? "Issued for every payment received."
            : "Issued for every refund on an invoiced booking."
      }
      actions={<Badge tone="info">Next: {series.next}</Badge>}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label="Prefix" value={prefix} maxLength={8} disabled={!canManage} onChange={(e) => setPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} />
        <TextField
          label="Pattern"
          value={pattern}
          disabled={!canManage}
          onChange={(e) => setPattern(e.target.value)}
          className="sm:col-span-2"
          hint={gstLimited ? `GST: at most 16 characters, unique per financial year. Preview: ${preview} (${preview.length})` : `Preview: ${preview}`}
          error={gstLimited && preview.length > 16 ? `This makes ${preview.length} characters; GST allows 16.` : undefined}
        />
        <SelectField label="Start again from 1" value={reset} disabled={!canManage} onChange={(e) => setReset(e.target.value as Reset)} className="sm:col-span-2">
          {(Object.keys(RESET_LABEL) as Reset[]).map((r) => (
            <option key={r} value={r}>
              {RESET_LABEL[r]}
            </option>
          ))}
        </SelectField>
        {canManage && (
          <div className="flex items-end justify-end gap-2">
            {dirty && (
              <Button
                variant="ghost"
                onClick={() => {
                  setPrefix(series.prefix);
                  setPattern(series.pattern);
                  setReset(series.reset);
                }}
              >
                Undo
              </Button>
            )}
            <Button variant="primary" disabled={!dirty || busy} onClick={save}>
              Save
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

/**
 * Settings -> Numbering: the booking code prefix and length, and the patterns of invoice, receipt and
 * credit note numbers. Issued numbers never change; a new pattern applies from the next one.
 */
export default function NumberingPage() {
  const { can } = useAdminMe();
  const canManage = can("settings.manage");
  const { data, error, mutate } = useSWR("/v1/admin/numbering", () => adminApi.GET("/numbering").then(unwrap<Numbering>));
  const [prefix, setPrefix] = useState("");
  const [length, setLength] = useState<6 | 8>(6);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (data) {
      setPrefix(data.booking.prefix);
      setLength(data.booking.length as 6 | 8);
    }
  }, [data]);

  async function saveBooking() {
    setBusy(true);
    try {
      const next = await adminApi.PATCH("/numbering", { body: { booking: { prefix, length } } }).then(unwrap<Numbering>);
      await mutate(next, { revalidate: false });
      toast.success("Booking code settings saved. New bookings use them.");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Couldn't save."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Numbering"
        description="How booking codes and payment papers are numbered. Numbers already issued never change; changes apply from the next one."
      />
      {error ? (
        <ErrorState message={extractErrorMessage(error, "Couldn't load numbering.")} onRetry={() => mutate()} />
      ) : !data ? (
        <div className="space-y-4">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : (
        <div className="space-y-4">
          <Card
            title="Booking codes"
            description="Shown to bookers and hosts, printed on the pass and in every message. Scrambled from the running number with a secret key, so outsiders can't tell how many bookings there are. The last character catches typing mistakes."
            actions={<Badge tone="neutral">{data.booking.issued} issued</Badge>}
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <TextField
                label="Prefix"
                value={prefix}
                maxLength={6}
                disabled={!canManage}
                onChange={(e) => setPrefix(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))}
                hint="1 to 6 capital letters."
              />
              <SelectField label="Length" value={length} disabled={!canManage} onChange={(e) => setLength(Number(e.target.value) as 6 | 8)}>
                <option value={6}>6 characters + check (about 1 billion codes)</option>
                <option value={8}>8 characters + check (about 1 trillion codes)</option>
              </SelectField>
              <div className="flex flex-col justify-end">
                <p className="text-xs text-slate-500">Latest code</p>
                <p className="font-mono text-base font-semibold text-slate-900">{data.booking.example}</p>
              </div>
            </div>
            {canManage && (
              <div className="mt-4 flex justify-end">
                <Button variant="primary" disabled={busy || (prefix === data.booking.prefix && length === data.booking.length) || !prefix} onClick={saveBooking}>
                  Save
                </Button>
              </div>
            )}
            <p className="mt-3 text-xs text-slate-500">
              The team also sees each booking&apos;s running number (#42) and can search by it. Existing codes keep their old prefix.
            </p>
          </Card>

          <Card title="Pattern parts">
            <ul className="grid gap-x-6 gap-y-1 text-sm text-slate-600 sm:grid-cols-2">
              <li>
                <code className="font-mono text-slate-900">{"{PREFIX}"}</code> the prefix above
              </li>
              <li>
                <code className="font-mono text-slate-900">{"{FY}"}</code> financial year, e.g. 26-27
              </li>
              <li>
                <code className="font-mono text-slate-900">{"{YYYY}"}</code> / <code className="font-mono text-slate-900">{"{YY}"}</code> year
              </li>
              <li>
                <code className="font-mono text-slate-900">{"{MM}"}</code> month
              </li>
              <li>
                <code className="font-mono text-slate-900">{"{SEQ}"}</code> running number; <code className="font-mono text-slate-900">{"{SEQ:4}"}</code> pads to 4 digits
              </li>
              <li>Letters, digits, / and - between them</li>
            </ul>
          </Card>

          {data.documents.map((s) => (
            <SeriesCard key={s.kind} series={s} canManage={canManage} onSaved={(n) => mutate(n, { revalidate: false })} />
          ))}
        </div>
      )}
    </>
  );
}
