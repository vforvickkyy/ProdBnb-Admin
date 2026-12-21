"use client";

import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";

/**
 * Two-step sign-in for the admin console. After the password, every admin also enters a 6-digit code
 * from an authenticator app (Google Authenticator, 1Password, Authy...). The backend refuses every
 * /v1/admin/* call, and the database refuses admin reads, until the session is confirmed this way
 * (Supabase calls a confirmed session "aal2").
 */

/** Where the signed-in person is in the two-step sign-in. */
export type TwoStepState =
  | { kind: "done" }
  | { kind: "verify"; factorId: string }
  | { kind: "enroll" };

/** The assurance level written into the session's access token ("aal1" or "aal2"). Reads no network. */
export function sessionAal(session: Session | null | undefined): string | null {
  const token = session?.access_token;
  if (!token) return null;
  try {
    const part = token.split(".")[1] ?? "";
    const json = atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "="));
    const aal = (JSON.parse(json) as { aal?: unknown }).aal;
    return typeof aal === "string" ? aal : null;
  } catch {
    return null;
  }
}

export function isTwoStepConfirmed(session: Session | null | undefined): boolean {
  return sessionAal(session) === "aal2";
}

/** What the signed-in person still has to do: nothing, enter a code, or set up an authenticator app. */
export async function twoStepState(): Promise<TwoStepState> {
  const { data: level, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) throw error;
  if (level.currentLevel === "aal2") return { kind: "done" };
  const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
  if (listError) throw listError;
  const verified = factors.totp.find((f) => f.status === "verified");
  return verified ? { kind: "verify", factorId: verified.id } : { kind: "enroll" };
}

export interface Enrollment {
  factorId: string;
  /** An SVG image (data: URL) of the QR code to scan. */
  qrCode: string;
  /** The same key as text, for typing in by hand. */
  secret: string;
}

/** Starts setting up an authenticator app: clears any half-finished attempt, then returns a fresh QR code. */
export async function startEnrollment(): Promise<Enrollment> {
  const { data: factors } = await supabase.auth.mfa.listFactors();
  // A setup abandoned earlier (QR shown, code never entered) stays behind as an unverified factor and
  // would block a new one with the same name.
  for (const factor of factors?.all ?? []) {
    if (factor.factor_type === "totp" && factor.status !== "verified") {
      await supabase.auth.mfa.unenroll({ factorId: factor.id });
    }
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: `Admin console ${new Date().toISOString().slice(0, 10)}`,
  });
  if (error) throw error;
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

/** Checks a 6-digit code against the app. On success the session becomes "aal2". */
export async function confirmCode(factorId: string, code: string): Promise<void> {
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\s+/g, "") });
  if (error) throw error;
}
