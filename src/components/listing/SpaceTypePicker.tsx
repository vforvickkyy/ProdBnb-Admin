"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/cn";

export interface SpaceTypeOption {
  id: string;
  name: string;
  group_name?: string | null;
  position?: number;
}

/** Most listings are one or two kinds of space; a film city with many sets can tick more. */
export const SPACE_TYPE_MAX = 10;

/**
 * "What type of place is this?" -- the exact kinds of space smart search matches ("court room in
 * Chandigarh"). Grouped like the catalog (Sets, Studios, Homes...), chips inside each group.
 */
export function SpaceTypePicker({
  options,
  selected,
  onChange,
  max = SPACE_TYPE_MAX,
}: {
  options: SpaceTypeOption[];
  selected: string[];
  onChange: (ids: string[]) => void;
  max?: number;
}) {
  const atMax = selected.length >= max;
  const groups = new Map<string, SpaceTypeOption[]>();
  for (const o of [...options].sort(
    (a, b) =>
      (a.position ?? 0) - (b.position ?? 0) || a.name.localeCompare(b.name),
  )) {
    const key = o.group_name?.trim() || "Other";
    groups.set(key, [...(groups.get(key) ?? []), o]);
  }
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium text-slate-700">
        Type of place
        <span className="ml-2 text-xs font-normal text-slate-500">
          {selected.length} selected · up to {max}
        </span>
      </legend>
      <p className="mb-3 text-xs text-slate-500">
        What people would search for to find this place, e.g. “Court room” or
        “Warehouse”. A film city can tick each of its sets.
      </p>
      {options.length === 0 ? (
        <p className="text-sm text-slate-500">
          No space types yet — add some in Catalog → Space types.
        </p>
      ) : (
        <div className="space-y-4">
          {[...groups.entries()].map(([group, items]) => (
            <div key={group}>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {group}
              </p>
              <div className="flex flex-wrap gap-2">
                {items.map((option) => {
                  const on = selected.includes(option.id);
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      disabled={!on && atMax}
                      onClick={() =>
                        onChange(
                          on
                            ? selected.filter((id) => id !== option.id)
                            : [...selected, option.id],
                        )
                      }
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 disabled:cursor-not-allowed disabled:opacity-40",
                        on
                          ? "border-accent-500 bg-accent-50 text-accent-700"
                          : "border-slate-200 bg-white text-slate-700 hover:border-slate-300",
                      )}
                    >
                      {on && <Check aria-hidden className="h-3.5 w-3.5" />}
                      {option.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </fieldset>
  );
}
