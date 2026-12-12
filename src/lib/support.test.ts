import { describe, expect, it } from "vitest";
import { groupByDay, inboxQuery, previewAutoReply, slugify } from "./support";
import { NAV_SECTIONS } from "./nav";

describe("support", () => {
  it("map each inbox view to the right filters", () => {
    expect(inboxQuery("needs_reply")).toEqual({ status: "open" });
    expect(inboxQuery("mine")).toEqual({ status: "active", assigned: "me" });
    expect(inboxQuery("unassigned")).toEqual({ status: "active", assigned: "none" });
    expect(inboxQuery("urgent")).toEqual({ status: "active", priority: "urgent" });
    expect(inboxQuery("all")).toEqual({});
  });

  it("make clean slugs", () => {
    expect(slugify("  Payments & Refunds!  ")).toBe("payments-refunds");
    expect(slugify("Café rooftop")).toBe("cafe-rooftop");
    expect(slugify("x".repeat(100))).toHaveLength(80);
  });

  it("group messages by day in order", () => {
    const groups = groupByDay([
      { created_at: "2026-12-10T05:00:00Z" },
      { created_at: "2026-12-10T06:00:00Z" },
      { created_at: "2026-12-11T06:00:00Z" },
    ]);
    expect(groups.map((g) => g.items.length)).toEqual([2, 1]);
  });

  it("fill the auto-reply preview", () => {
    expect(previewAutoReply("Chat {ref}. We're here {hours}.", "10am–7pm IST")).toBe("Chat SUP-1042. We're here 10am–7pm IST.");
  });

  it("have a Support menu, every page needing support.manage, with the inbox count", () => {
    const items = NAV_SECTIONS.flatMap((s) => s.groups.flatMap((g) => g.items)).filter((i) => i.href.startsWith("/support"));
    expect(items.map((i) => i.href).sort()).toEqual(
      ["/support", "/support/articles", "/support/reasons", "/support/saved-replies", "/support/settings"].sort(),
    );
    expect(items.every((i) => i.permission === "support.manage")).toBe(true);
    expect(items.find((i) => i.href === "/support")).toMatchObject({ count: "support" });
  });
});
