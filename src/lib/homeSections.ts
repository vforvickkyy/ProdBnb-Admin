import type { components } from "@/types/admin-api";

export type HomeSection = components["schemas"]["AdminHomeSection"];
export type HomeKind = HomeSection["kind"];

/** What each kind of row is, in the team's words, and what it starts with when added. */
export const HOME_KINDS: Record<HomeKind, { label: string; help: string; title: string; subtitle?: string; nearby?: boolean }> = {
  collection: { label: "Collection", help: "The listings you pick by hand, in your order.", title: "" },
  near: { label: "Chosen location", help: "Listings around the place someone picked, or around them. Hidden until they choose.", title: "Locations {place}", nearby: true },
  under_price: { label: "Under a price", help: "Listings that start at or below a price.", title: "Locations under {price}", subtitle: "{place}", nearby: true },
  popular: { label: "Most booked (automatic)", help: "The most booked and messaged listings of the last 90 days.", title: "Popular right now" },
  instant: { label: "Book instantly", help: "Listings that confirm as soon as they're paid.", title: "Book instantly" },
  city: { label: "Best in a city", help: "The best listings in one city.", title: "Best in {city}" },
  new: { label: "Newest", help: "The latest listings.", title: "New on {brand}" },
  recently_viewed: { label: "Recently viewed", help: "What this person opened lately. Hidden until they open something.", title: "Recently viewed" },
  cities: { label: "City tiles", help: "Cities with the most listings.", title: "Popular cities" },
  for_you: { label: "Picked for them", help: "Ranked by what the person shoots, saved and viewed.", title: "Picked for you" },
  shoot_types: { label: "Shoot types", help: "“What are you shooting?”: one photo tile per shoot type. Set each photo in Catalog → Shoot types.", title: "What are you shooting?" },
  space_types: { label: "Types of space", help: "One tile per type of space.", title: "Types of space" },
};

/** What the "how many" number counts, and whether a row holds listings at all. */
export const TILE_KINDS: Partial<Record<HomeKind, string>> = { cities: "Cities to show", shoot_types: "Shoot types to show", space_types: "Types to show" };

export interface SectionForm {
  kind: HomeKind;
  title: string;
  subtitle: string;
  collection_id: string;
  auto_fill: boolean;
  city: string;
  /** Rupees, as typed. */
  price: string;
  radius_km: string;
  nearby_only: boolean;
  item_limit: string;
  layout: HomeSection["layout"];
}

export function emptyForm(kind: HomeKind): SectionForm {
  const k = HOME_KINDS[kind];
  return { kind, title: k.title, subtitle: k.subtitle ?? "", collection_id: "", auto_fill: false, city: "", price: kind === "under_price" ? "5000" : "", radius_km: "25", nearby_only: k.nearby ?? false, item_limit: kind === "space_types" ? "20" : "10", layout: "row" };
}

export function formFrom(s: HomeSection): SectionForm {
  return {
    kind: s.kind,
    title: s.title,
    subtitle: s.subtitle,
    collection_id: s.collection_id ?? "",
    auto_fill: s.auto_fill,
    city: s.city ?? "",
    price: s.price_max_minor ? String(s.price_max_minor / 100) : "",
    radius_km: String(s.radius_km),
    nearby_only: s.nearby_only,
    item_limit: String(s.item_limit),
    layout: s.layout,
  };
}

/** The first thing wrong with the form, or null. */
export function formProblem(f: SectionForm): string | null {
  if (!f.title.trim()) return "Give the section a title.";
  if (f.kind === "collection" && !f.collection_id) return "Choose a collection.";
  if (f.kind === "city" && !f.city.trim()) return "Choose a city.";
  if (f.kind === "under_price" && !(Number(f.price) >= 1)) return "Enter the highest price in rupees.";
  const radius = Number(f.radius_km);
  if (!(radius >= 1 && radius <= 200)) return "Distance must be between 1 and 200 km.";
  const limit = Number(f.item_limit);
  if (!(Number.isInteger(limit) && limit >= 1 && limit <= 20)) return "Show between 1 and 20.";
  if (f.layout === "grid" && !(f.kind in TILE_KINDS) && limit % 2 === 1) return "Two across needs an even number, like 8 or 10.";
  return null;
}

export function formBody(f: SectionForm) {
  return {
    title: f.title.trim(),
    subtitle: f.subtitle.trim(),
    collection_id: f.kind === "collection" ? f.collection_id : null,
    auto_fill: f.kind === "collection" && f.auto_fill,
    city: f.kind === "city" ? f.city.trim() : null,
    price_max_minor: f.kind === "under_price" ? Math.round(Number(f.price) * 100) : null,
    radius_km: Number(f.radius_km),
    nearby_only: f.kind === "near" || f.nearby_only,
    item_limit: Number(f.item_limit),
    layout: f.kind in TILE_KINDS ? ("row" as const) : f.layout,
  };
}

/** How the title will read, with an example place. */
export function previewTitle(f: Pick<SectionForm, "title" | "price" | "city">, brand: string): string {
  const words: Record<string, string> = {
    place: "in Manali",
    price: Number(f.price) > 0 ? `₹${Number(f.price).toLocaleString("en-IN")}` : "",
    city: f.city,
    brand,
  };
  const text = f.title.replace(/\{(place|price|city|brand)\}/g, (_, k: string) => words[k] ?? "").replace(/\s+/g, " ").trim();
  return text ? text[0]!.toUpperCase() + text.slice(1) : "";
}

export function moved<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}
