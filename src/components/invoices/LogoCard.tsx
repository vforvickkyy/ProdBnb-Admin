"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ImageOff, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { extractErrorMessage } from "@/components/ui/ErrorState";
import { Segmented } from "@/components/ui/Segmented";
import type { InvoiceSettings } from "@/components/invoices/invoiceText";
import { adminApi, fetchAdminFile, sendAdminFile, unwrap } from "@/lib/api";

export type LogoMode = InvoiceSettings["logo_mode"];

const MAX_BYTES = 1024 * 1024;

/**
 * The logo at the top of booking passes, booking sheets, receipts, invoices and credit notes. The
 * choice (brand / uploaded / none) is part of the template and saved with it; uploading or removing
 * an image happens straight away. PNG and JPEG only: those are what the PDFs can print.
 */
export function LogoCard({
  settings,
  mode,
  onModeChange,
  onSettings,
  canEdit,
}: {
  settings: InvoiceSettings;
  mode: LogoMode;
  onModeChange: (mode: LogoMode) => void;
  onSettings: (next: InvoiceSettings) => void;
  canEdit: boolean;
}) {
  const [brandUrl, setBrandUrl] = useState<string | null>(null);
  const [customUrl, setCustomUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const hasCustom = Boolean(settings.logo_mime);

  // Both images are fetched up front so switching between them shows the right one at once.
  useEffect(() => {
    let live = true;
    fetchAdminFile("/invoice-settings/logo?which=brand")
      .then((blob) => live && setBrandUrl(URL.createObjectURL(blob)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    let live = true;
    if (!settings.logo_mime) return;
    fetchAdminFile("/invoice-settings/logo?which=custom")
      .then((blob) => live && blob.size > 0 && setCustomUrl(URL.createObjectURL(blob)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [settings.logo_mime, settings.logo_updated_at]);

  async function upload(file: File) {
    if (!["image/png", "image/jpeg"].includes(file.type)) {
      toast.error("Choose a PNG or JPEG image. SVG and other formats can't be printed on the PDFs.");
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error("The logo must be 1 MB or smaller.");
      return;
    }
    setBusy(true);
    try {
      const next = await sendAdminFile<InvoiceSettings>("/invoice-settings/logo", "PUT", file, file.type);
      onSettings(next);
      onModeChange("custom");
      toast.success("Logo uploaded. Every paper uses it from now on.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Couldn't upload the logo."));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function remove() {
    setBusy(true);
    try {
      const next = unwrap(await adminApi.DELETE("/invoice-settings/logo"));
      setCustomUrl(null);
      onSettings(next);
      onModeChange(next.logo_mode);
      toast.success(next.logo_mode === "none" ? "Uploaded logo removed." : "Uploaded logo removed. The papers use the brand logo again.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Couldn't remove the logo."));
    } finally {
      setBusy(false);
      setConfirmRemove(false);
    }
  }

  const shown = mode === "custom" ? customUrl : mode === "brand" ? brandUrl : null;
  const options: { value: LogoMode; label: string }[] = [
    { value: "brand", label: "Brand logo" },
    ...(hasCustom ? [{ value: "custom" as const, label: "Uploaded logo" }] : []),
    { value: "none", label: "No logo" },
  ];

  return (
    <Card title="Logo" description="Printed at the top of booking passes, booking sheets, receipts, invoices and credit notes. Without a logo, the company name is printed in its place.">
      <div className="flex flex-wrap items-center gap-3">
        {canEdit ? (
          <Segmented label="Logo on the papers" value={mode} options={options} onChange={onModeChange} />
        ) : (
          <span className="text-sm text-slate-600">{options.find((o) => o.value === mode)?.label}</span>
        )}
      </div>

      {/* Always white, in dark mode too: this is how it looks on the paper. */}
      <div className="mt-4 flex h-24 items-center justify-center rounded-xl border border-dashed border-slate-200 px-4 text-[#64748b]" style={{ backgroundColor: "#ffffff" }}>
        {mode === "none" ? (
          <span className="flex items-center gap-2 text-sm">
            <ImageOff aria-hidden className="h-4 w-4" /> No logo: the company name is printed instead.
          </span>
        ) : shown ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shown} alt="The logo printed on the papers" className="max-h-16 max-w-[240px] object-contain" />
        ) : (
          <span className="text-sm">Loading…</span>
        )}
      </div>

      {canEdit && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f);
            }}
          />
          <Button size="sm" onClick={() => input.current?.click()} disabled={busy}>
            <Upload aria-hidden className="h-3.5 w-3.5" /> {busy ? "Uploading…" : hasCustom ? "Replace uploaded logo" : "Upload a logo"}
          </Button>
          {hasCustom && (
            <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(true)} disabled={busy}>
              <Trash2 aria-hidden className="h-3.5 w-3.5" /> Remove uploaded logo
            </Button>
          )}
          <span className="text-xs text-slate-500">PNG or JPEG, up to 1 MB. A wide logo on a transparent or white background prints best.</span>
        </div>
      )}

      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title="Remove the uploaded logo?"
        description="The papers go back to the brand logo. You can upload another one any time."
        confirmLabel="Remove"
        danger
        busy={busy}
        onConfirm={() => void remove()}
      />
    </Card>
  );
}
