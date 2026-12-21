"use client";

import { useEffect, useState } from "react";
import { INPUT_CLASS } from "@/components/ui/Field";
import { BRAND_NAME } from "@/lib/config";
import { confirmCode, startEnrollment, type Enrollment, type TwoStepState } from "@/lib/twoStep";

const BUTTON_CLASS =
  "h-9 w-full rounded-lg bg-accent-500 text-sm font-medium text-snow shadow-sm transition-colors hover:bg-accent-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:cursor-not-allowed disabled:opacity-50";

/**
 * The second sign-in step: set up an authenticator app (first time: scan a QR code) or enter the
 * 6-digit code it shows. Nothing past this screen works until it's done -- the backend checks too.
 */
export function TwoStepForm({
  state,
  onDone,
  onSwitchAccount,
}: {
  state: Exclude<TwoStepState, { kind: "done" }>;
  onDone: () => void;
  onSwitchAccount: () => void;
}) {
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showSecret, setShowSecret] = useState(false);

  useEffect(() => {
    if (state.kind !== "enroll") return;
    let cancelled = false;
    startEnrollment()
      .then((e) => {
        if (!cancelled) setEnrollment(e);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [state.kind]);

  const factorId = state.kind === "verify" ? state.factorId : enrollment?.factorId;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!factorId) return;
    setError(null);
    setBusy(true);
    try {
      await confirmCode(factorId, code);
      onDone();
    } catch (err) {
      setCode("");
      setError(err instanceof Error && /invalid|expired/i.test(err.message) ? "That code didn't match. Try the newest one in the app." : err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="relative w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 shadow-pop">
      <h1 className="text-xl font-semibold tracking-tight text-slate-900">
        {state.kind === "enroll" ? "Set up two-step sign-in" : "Enter your code"}
      </h1>
      {state.kind === "enroll" ? (
        <>
          <p className="mt-1 text-sm text-slate-500">
            {BRAND_NAME} Admin needs a code from an authenticator app each time you sign in. Scan this with Google Authenticator,
            1Password, Authy or similar, then type the 6-digit code it shows.
          </p>
          <div className="my-5 flex min-h-[176px] items-center justify-center rounded-xl border border-slate-200 bg-white p-3">
            {enrollment ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={enrollment.qrCode} alt="QR code for your authenticator app" width={160} height={160} className="h-40 w-40" />
            ) : (
              <span className="text-sm text-slate-500">{error ? "Couldn't start the setup." : "Preparing…"}</span>
            )}
          </div>
          {enrollment && (
            <div className="-mt-2 mb-4 text-xs text-slate-500">
              {showSecret ? (
                <p>
                  Key: <code className="select-all break-all rounded bg-slate-100 px-1 py-px text-slate-700">{enrollment.secret}</code>
                </p>
              ) : (
                <button type="button" onClick={() => setShowSecret(true)} className="underline underline-offset-2 hover:text-slate-700">
                  Can&apos;t scan? Show the key to type in
                </button>
              )}
            </div>
          )}
        </>
      ) : (
        <p className="mb-5 mt-1 text-sm text-slate-500">Open your authenticator app and type the 6-digit code for {BRAND_NAME} Admin.</p>
      )}
      <label htmlFor="two-step-code" className="mb-1.5 block text-[13px] font-medium text-slate-700">
        6-digit code
      </label>
      <input
        id="two-step-code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9 ]{6,7}"
        maxLength={7}
        required
        autoFocus
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/[^0-9 ]/g, ""))}
        className={`mb-5 h-9 tracking-[0.3em] ${INPUT_CLASS}`}
      />
      {error && (
        <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy || !factorId || code.replace(/\s/g, "").length !== 6} className={BUTTON_CLASS}>
        {busy ? "Checking…" : "Continue"}
      </button>
      <button type="button" onClick={onSwitchAccount} className="mt-4 w-full text-center text-xs text-slate-500 underline-offset-2 hover:text-slate-700 hover:underline">
        Use a different account
      </button>
      {state.kind === "verify" && (
        <p className="mt-4 text-xs leading-5 text-slate-500">Lost your phone? Ask another admin or the developer to reset your two-step sign-in.</p>
      )}
    </form>
  );
}
