"use client";

import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { KeyRound } from "lucide-react";
import { Guide } from "@/components/messaging/ChannelCard";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { ErrorState, extractErrorMessage } from "@/components/ui/ErrorState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { Switch } from "@/components/ui/Switch";
import { adminApi, unwrap } from "@/lib/api";
import { API_BASE_URL } from "@/lib/config";
import { useAdminMe } from "@/lib/useAdminMe";

type Method = "email_password" | "email_code" | "phone" | "google" | "apple";
interface Settings {
  methods: Record<Method, boolean>;
  email_code_length: number;
}

const METHODS: { id: Method; label: string; description: string }[] = [
  { id: "email_password", label: "Email and password", description: "Sign up confirms the email with a code first. “Forgot password” signs in with an email code." },
  { id: "email_code", label: "Email code", description: "Log in with a one-time code sent by email, no password needed." },
  { id: "phone", label: "Phone number", description: "Log in with a code sent by SMS. Needs SMS set up (Messaging → SMS setup)." },
  { id: "google", label: "Google", description: "“Continue with Google”. Switch on only after Google is set up in Supabase (guide below)." },
  { id: "apple", label: "Apple", description: "“Continue with Apple”. Switch on only after Apple is set up in Supabase (guide below)." },
];

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
const SUPABASE_REF = SUPABASE_URL.match(/^https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1] ?? null;

/**
 * Which ways to log in the website and apps offer. The providers themselves (Google and Apple
 * keys, SMS, code length) are set up in Supabase Auth; these switches decide which buttons people
 * see, so a button never appears for something that isn't ready.
 */
export default function SignInMethodsPage() {
  const { can } = useAdminMe();
  const canManage = can("site.manage");
  const settings = useSWR("/v1/admin/site/sign-in-methods", () => adminApi.GET("/site/sign-in-methods").then(unwrap<Settings>));
  const site = useSWR(`${API_BASE_URL}/v1/site-config`, (url: string) =>
    // Same key as Website -> Maps, so both pages keep the whole config here and pick what they need.
    fetch(url).then(async (r) => ((await r.json()) as { data: { site: { url: string | null } } }).data)
  );
  const [busy, setBusy] = useState<Method | null>(null);

  async function toggle(id: Method, on: boolean) {
    setBusy(id);
    try {
      const next = await adminApi.PATCH("/site/sign-in-methods", { body: { [id]: on } }).then(unwrap<Settings>);
      await settings.mutate(next, { revalidate: false });
      toast.success(`${METHODS.find((m) => m.id === id)!.label} ${on ? "shown" : "hidden"} on the website and apps.`);
    } catch (e) {
      toast.error(extractErrorMessage(e, "Could not save."));
    } finally {
      setBusy(null);
    }
  }

  const siteUrl = site.data?.site?.url ?? "https://your-website";
  const callback = SUPABASE_URL ? `${SUPABASE_URL}/auth/v1/callback` : "https://<project>.supabase.co/auth/v1/callback";
  const dashboard = SUPABASE_REF ? `supabase.com/dashboard/project/${SUPABASE_REF}` : "supabase.com/dashboard";
  const codeLength = settings.data?.email_code_length;

  return (
    <>
      <PageHeader
        title="Sign-in methods"
        description="Choose how people log in on the website and in the apps. Google, Apple and the code length are set up in Supabase (guides below); these switches decide which buttons people see."
      />
      {settings.isLoading ? (
        <Skeleton className="h-72 w-full rounded-xl" />
      ) : settings.error || !settings.data ? (
        <ErrorState message={extractErrorMessage(settings.error, "Failed to load.")} onRetry={() => settings.mutate()} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <Card
              title={
                <span className="flex items-center gap-2">
                  <KeyRound aria-hidden className="h-4 w-4 text-slate-400" /> Shown to people
                </span>
              }
            >
              <div className="divide-y divide-slate-200">
                {METHODS.map((m) => (
                  <div key={m.id} className="py-4 first:pt-0 last:pb-0">
                    <Switch
                      checked={settings.data!.methods[m.id]}
                      onChange={(on) => void toggle(m.id, on)}
                      disabled={!canManage || busy !== null}
                      label={m.label}
                      description={m.description}
                    />
                  </div>
                ))}
              </div>
              {!canManage && <p className="mt-4 text-xs text-slate-500">Only a super admin can change these.</p>}
            </Card>

            <Card
              title="Email codes"
              actions={
                codeLength === 6 ? (
                  <Badge tone="success" dot>
                    6 digits
                  </Badge>
                ) : (
                  <Badge tone="warning" dot>
                    {codeLength} digits
                  </Badge>
                )
              }
            >
              <p className="text-sm text-slate-700">
                Codes are currently <strong>{codeLength} digits</strong>. This is learned from the codes Supabase sends, and the website and apps
                always show the right number of boxes.
              </p>
              {codeLength !== 6 && (
                <p className="mt-2 text-sm text-slate-700">
                  To use 6 digits: Supabase → Authentication → Sign In / Providers → Email → <strong>Email OTP Length</strong> = 6. It updates
                  here after the next code is sent.
                </p>
              )}
            </Card>
          </div>

          <div className="space-y-6">
            <Guide
              title="Email (do this first)"
              steps={[
                <>
                  Open <span className="font-medium">{dashboard}</span> → Authentication → Sign In / Providers → <strong>Email</strong>.
                </>,
                <>
                  Turn on <strong>Confirm email</strong>, so new accounts must enter the emailed code before they can use the account.
                </>,
                <>
                  Set <strong>Email OTP Length</strong> to <strong>6</strong> and Email OTP Expiration to 600 seconds (10 minutes).
                </>,
                <>
                  Authentication → URL Configuration: Site URL <span className="font-mono">{siteUrl}</span>, and add{" "}
                  <span className="font-mono break-all">{siteUrl}/auth/callback</span> under Redirect URLs.
                </>,
              ]}
            />
            <Guide
              title="Google"
              steps={[
                <>
                  <span className="font-medium">console.cloud.google.com</span> → APIs &amp; Services → OAuth consent screen: app name, logo, support
                  email, and your website domain.
                </>,
                <>
                  Credentials → Create credentials → OAuth client ID → <strong>Web application</strong>. Authorized redirect URI:{" "}
                  <span className="font-mono break-all">{callback}</span>
                </>,
                <>
                  In Supabase → Authentication → Sign In / Providers → <strong>Google</strong>: switch it on, paste the Client ID and Client secret.
                  Also add the iPhone and Android client IDs under “Client IDs” so the apps work too.
                </>,
                <>Switch Google on here. The button appears within a minute.</>,
              ]}
            />
            <Guide
              title="Apple"
              steps={[
                <>
                  <span className="font-medium">developer.apple.com</span> → Identifiers: on the app&apos;s App ID, turn on{" "}
                  <strong>Sign in with Apple</strong>.
                </>,
                <>
                  Identifiers → + → <strong>Services ID</strong> (e.g. <span className="font-mono">com.yourcompany.web</span>). Turn on Sign in with
                  Apple → Configure: domain <span className="font-mono">{SUPABASE_REF ? `${SUPABASE_REF}.supabase.co` : "<project>.supabase.co"}</span>,
                  return URL <span className="font-mono break-all">{callback}</span>
                </>,
                <>Keys → + → Sign in with Apple → download the .p8 key. Note the Key ID and your Team ID.</>,
                <>
                  Supabase → Sign In / Providers → <strong>Apple</strong>: switch on, enter the Services ID and the app&apos;s bundle ID as Client IDs,
                  and paste the secret key Supabase builds from the .p8 file, Team ID and Key ID.
                </>,
                <>
                  Apple&apos;s secret expires after 6 months: set a reminder to make a new one. Then switch Apple on here.
                </>,
              ]}
            />
          </div>
        </div>
      )}
    </>
  );
}
