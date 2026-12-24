import { describe, expect, it } from "vitest";
import { emptyForm, formBody, formFrom, formProblem, moved, previewTitle, type HomeSection } from "./homeSections";

describe("home sections form", () => {
  it("says what is missing", () => {
    expect(formProblem({ ...emptyForm("collection"), title: "Featured" })).toContain("collection");
    expect(formProblem(emptyForm("city"))).toContain("city");
    expect(formProblem({ ...emptyForm("under_price"), price: "" })).toContain("price");
    expect(formProblem({ ...emptyForm("new"), item_limit: "40" })).toContain("20");
    expect(formProblem(emptyForm("under_price"))).toBeNull();
  });
  it("saves rupees as paise and only what the kind uses", () => {
    expect(formBody({ ...emptyForm("under_price"), city: "Goa" })).toMatchObject({ price_max_minor: 500000, city: null, collection_id: null, nearby_only: true });
    const saved = { id: "x", kind: "under_price", position: 0, is_enabled: true, ...formBody(emptyForm("under_price")) } as HomeSection;
    expect(formBody(formFrom(saved))).toEqual(formBody(emptyForm("under_price")));
  });
  it("keeps two across even", () => {
    const grid = { ...emptyForm("new"), layout: "grid" as const };
    expect(formProblem(grid)).toBeNull();
    expect(formProblem({ ...grid, item_limit: "9" })).toContain("even");
    expect(formBody(grid).layout).toBe("grid");
    expect(formBody({ ...emptyForm("shoot_types"), layout: "grid" }).layout).toBe("row");
  });
  it("previews and reorders", () => {
    expect(previewTitle({ title: "{place} under {price}", price: "5000", city: "" }, "B")).toBe("In Manali under ₹5,000");
    expect(moved(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
  });
});
