import { renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";

const { getSessionMock, onAuthStateChangeMock, getMeMock } = vi.hoisted(() => ({
  getSessionMock: vi.fn(),
  onAuthStateChangeMock: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
  getMeMock: vi.fn(),
}));

vi.mock("./supabase", () => ({
  supabase: { auth: { getSession: getSessionMock, onAuthStateChange: onAuthStateChangeMock } },
}));
vi.mock("./api", () => ({ getMe: getMeMock, adminApi: { GET: vi.fn(() => new Promise(() => undefined)) }, unwrap: vi.fn() }));

import { useAdminGate } from "./useAdminGate";

/** A fake access token carrying only the assurance level the gate reads. */
function tokenWith(aal: string): string {
  const payload = btoa(JSON.stringify({ sub: "u1", aal })).replace(/=+$/, "");
  return `x.${payload}.y`;
}
const CONFIRMED = tokenWith("aal2");

// SWR's default cache is a module-level singleton -- without a fresh
// provider per test, one test's cached "/v1/me" response leaks into the
// next render of the same hook, even with the mock reconfigured.
function renderGate() {
  return renderHook(() => useAdminGate(), {
    wrapper: ({ children }) => createElement(SWRConfig, { value: { provider: () => new Map() } }, children),
  });
}

describe("useAdminGate", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("reports signed-out when there is no Supabase session at all", async () => {
    getSessionMock.mockResolvedValue({ data: { session: null } });
    const { result } = renderGate();
    await waitFor(() => expect(result.current).toBe("signed-out"));
    expect(getMeMock).not.toHaveBeenCalled();
  });

  it("treats a session without the authenticator-app step as signed-out, so /login can finish it", async () => {
    getSessionMock.mockResolvedValue({ data: { session: { access_token: tokenWith("aal1") } } });
    const { result } = renderGate();
    await waitFor(() => expect(result.current).toBe("signed-out"));
    expect(getMeMock).not.toHaveBeenCalled();
  });

  it("reports not-admin for an authenticated user without the admin role", async () => {
    getSessionMock.mockResolvedValue({ data: { session: { access_token: CONFIRMED } } });
    getMeMock.mockResolvedValue({ data: { profile: { id: "u1" }, roles: ["booker"] } });
    const { result } = renderGate();
    await waitFor(() => expect(result.current).toBe("not-admin"));
  });

  it("reports admin only when the roles array actually includes 'admin'", async () => {
    getSessionMock.mockResolvedValue({ data: { session: { access_token: CONFIRMED } } });
    getMeMock.mockResolvedValue({ data: { profile: { id: "u1" }, roles: ["booker", "admin"] } });
    const { result } = renderGate();
    await waitFor(() => expect(result.current).toBe("admin"));
  });

  it("treats a 401 from /v1/me the same as signed-out, not a crash", async () => {
    getSessionMock.mockResolvedValue({ data: { session: { access_token: CONFIRMED } } });
    getMeMock.mockRejectedValue(Object.assign(new Error("Unauthorized"), { status: 401 }));
    const { result } = renderGate();
    await waitFor(() => expect(result.current).toBe("signed-out"));
  });

  it("does not sign the admin out over a network failure, rate limit or server error", async () => {
    getSessionMock.mockResolvedValue({ data: { session: { access_token: CONFIRMED } } });
    for (const failure of [new TypeError("Failed to fetch"), Object.assign(new Error("Too many requests"), { status: 429 }), Object.assign(new Error("Bad gateway"), { status: 502 })]) {
      getMeMock.mockRejectedValue(failure);
      const { result, unmount } = renderGate();
      await waitFor(() => expect(result.current).toBe("unreachable"));
      unmount();
    }
  });
});
