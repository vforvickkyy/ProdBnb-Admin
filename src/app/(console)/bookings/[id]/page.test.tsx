import { Suspense } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import { describe, expect, it, vi, beforeEach } from "vitest";
import BookingDetailPage from "./page";

const { getMock } = vi.hoisted(() => ({ getMock: vi.fn() }));

// See src/app/users/[id]/page.test.tsx for why `use` needs a polyfill under
// this project's pinned React 18.3 when running outside Next's own build.
vi.mock("react", async () => {
  const actual = await vi.importActual<typeof import("react")>("react");
  function usePolyfill<T>(promise: Promise<T> & { status?: string; value?: T; reason?: unknown }): T {
    if (promise.status === "fulfilled") return promise.value as T;
    if (promise.status === "rejected") throw promise.reason;
    if (promise.status === undefined) {
      promise.status = "pending";
      promise.then(
        (v) => {
          promise.status = "fulfilled";
          promise.value = v;
        },
        (e) => {
          promise.status = "rejected";
          promise.reason = e;
        }
      );
    }
    throw promise;
  }
  return { ...actual, use: usePolyfill };
});

vi.mock("@/components/AdminShell", () => ({
  AdminShell: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn() } }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, adminApi: { GET: getMock, POST: vi.fn() } };
});

function ok(data: unknown) {
  return Promise.resolve({ data: { data }, error: undefined, response: { status: 200 } });
}
function okPage(rows: unknown[]) {
  return Promise.resolve({ data: { data: rows, meta: { page: 1, pageSize: 20, total: rows.length } }, error: undefined, response: { status: 200 } });
}

const baseBooking = {
  id: "b1",
  booking_code: "HKB-7Q4M9KX",
  booking_number: 42,
  listing_code: "HKLS01",
  location: { id: "l1", title: "Rooftop Studio", city: "Mumbai", region: null, timezone: "Asia/Kolkata", host_id: "h1", host: { first_name: "Ravi", last_name: "Kumar" }, primary_media_url: null },
  booker_id: "u1",
  booker: { first_name: "Ann", last_name: "Lee" },
  booking_type: "hourly",
  start_at: "2026-02-01T09:00:00Z",
  end_at: "2026-02-01T10:00:00Z",
  status: "confirmed",
  pricing_status: "priced",
  pricing: { base_amount_minor_units: 10000, platform_fee_minor_units: 500, tax_minor_units: 200, discount_minor_units: 0, total_amount_minor_units: 10700, currency: "INR" },
  payments: [{ id: "p1", status: "success", amount_minor_units: 10700, created_at: "2026-01-01T00:00:00Z" }],
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  cancelled_at: null,
  cancelled_by: null,
  cancellation_reason: null,
  hold_expired_at: null,
  hold_expires_at: null,
  check_in: null,
  checked_in_at: null,
  check_in_method: null,
  completed_at: null,
  cancelled_by_role: null,
  invoice_number: null,
  shoot: null,
  quoted_at: null,
};

const person = (name: string) => ({ id: name, name, email: `${name.toLowerCase()}@example.com`, phone: "+919800000000", joined_at: "2026-01-01T00:00:00Z", status: "active", city: null, bookings: 3, completed: 1, cancelled: 0 });
const overview = {
  booking_number: 42,
  booking_code: "HKB-7Q4M9KX",
  listing: { id: "l1", title: "Rooftop Studio", listing_code: "HKLS01", address: "1 Hill Road, Mumbai", timezone: "Asia/Kolkata", instant: true, price_on_request: false },
  booker: person("Ann"),
  host: person("Ravi"),
  papers: { invoice: null, receipts: [], credit_notes: [], invoice_pending_reason: null },
  pass: { audience: "admin", booking_code: "HKB-7Q4M9KX", link: "https://example.com/v/HKB-7Q4M9KX?k=x", qr_svg: "<svg></svg>", valid: true },
  check_in: null,
  completed: null,
  cancelled_by: null,
  refund: null,
};
const timeline = [
  { id: "email:1", at: "2026-01-01T00:01:00Z", type: "message", channel: "email", title: "Booking confirmation", audience: "booker", recipient: { id: "u1", name: "Ann Lee" }, to: "ann@example.com", status: "failed", detail: "Mailbox full", by: null, booking: { id: "b1", code: "HKB-7Q4M9KX" } },
];

function routes(extra: Record<string, unknown> = {}, permissions = ["bookings.view", "bookings.manage"]) {
  getMock.mockImplementation((path: string) => {
    if (path === "/me") return ok({ user_id: "u", email: null, first_name: null, last_name: null, team_role: "support", permissions });
    if (path === "/bookings/{id}") return ok({ ...baseBooking, ...extra });
    if (path === "/bookings/{id}/overview") return ok(overview);
    if (path === "/bookings/{id}/timeline") return ok(timeline);
    return okPage([]);
  });
}

function renderPage(id = "b1") {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <Suspense fallback={<div>Resolving route…</div>}>
        <BookingDetailPage params={Promise.resolve({ id })} />
      </Suspense>
    </SWRConfig>
  );
}

describe("Booking detail page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    routes();
  });

  it("leads with the booking code, number, state, people and pass", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { level: 1, name: "HKB-7Q4M9KX" })).toBeInTheDocument();
    expect(screen.getByText("#42")).toBeInTheDocument();
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
    expect(await screen.findByText("ann@example.com")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /QR code for booking HKB-7Q4M9KX/ })).toBeInTheDocument();
  });

  it("shows the messages timeline with failures and the delivery panel on the Messages tab", async () => {
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    fireEvent.click(screen.getByRole("tab", { name: /Messages/ }));
    expect(await screen.findByText("Mailbox full")).toBeInTheDocument();
    expect(screen.getByText("1 failed")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Notification delivery" })).toBeInTheDocument();
    expect(getMock).toHaveBeenCalledWith("/notifications/delivery-attempts", expect.objectContaining({ params: { query: expect.objectContaining({ booking_id: "b1" }) } }));
  });

  it("wraps the loading skeleton in role=status while the detail fetch is pending", async () => {
    let resolveDetail!: (v: unknown) => void;
    getMock.mockImplementation((path: string) => {
      if (path === "/bookings/{id}") return new Promise((resolve) => (resolveDetail = resolve));
      if (path === "/bookings/{id}/overview") return ok(overview);
      if (path === "/bookings/{id}/timeline") return ok([]);
      return okPage([]);
    });
    renderPage();
    await waitFor(() => expect(screen.queryByText("Resolving route…")).not.toBeInTheDocument());
    expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
    resolveDetail({ data: { data: baseBooking }, error: undefined, response: { status: 200 } });
    expect(await screen.findByRole("heading", { level: 1, name: "HKB-7Q4M9KX" })).toBeInTheDocument();
  });

  it("offers accept / decline / cancel on a paid request to an admin with bookings.manage", async () => {
    routes({ status: "requested" });
    renderPage();
    expect(await screen.findByRole("button", { name: "Accept" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Decline" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel booking" })).toBeInTheDocument();
    expect(screen.getByText("Waiting for host")).toBeInTheDocument();
  });

  it("doesn't let anyone accept a request that isn't paid for", async () => {
    routes({ status: "requested", payments: [] });
    renderPage();
    expect(await screen.findByRole("button", { name: "Not paid yet" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Accept" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Decline" })).toBeEnabled();
  });

  it("offers no actions to an admin without bookings.manage", async () => {
    routes({ status: "requested" }, ["bookings.view"]);
    renderPage();
    await screen.findByRole("heading", { level: 1 });
    await screen.findByText("ann@example.com");
    expect(screen.queryByRole("button", { name: "Accept" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel booking" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Send message/ })).not.toBeInTheDocument();
  });

  it("asks for a reason before cancelling", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Cancel booking" }));
    const dialog = await screen.findByRole("dialog");
    const submit = Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent === "Cancel booking")!;
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Venue unavailable" }));
    expect(submit).not.toBeDisabled();
  });
});
