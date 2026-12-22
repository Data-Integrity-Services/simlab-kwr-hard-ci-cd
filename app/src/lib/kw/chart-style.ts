import { BRAND } from "@/lib/kw/brand";

/**
 * The one shared style for every chart (shadcn charts, Recharts). Series colours come from COLOURS in
 * constants.ts, which takes the brand ones from brand.ts. Change the look here, not in a chart.
 */

/** A short load animation; "auto" turns it off for people who prefer reduced motion. */
export const ANIMATION = { isAnimationActive: "auto", animationDuration: 450, animationEasing: "ease-out" } as const;

/** Light dashed grid, no axis lines or ticks, no border around the chart. */
export const GRID = { stroke: BRAND.colours.line, strokeDasharray: "3 3" } as const;
export const AXIS = { tickLine: false, axisLine: false, tickMargin: 6, fontSize: 11 } as const;

/** Rounded ends for bars and whole stacks. */
export const BAR_RADIUS = 4;
export const BAR_GAP = "24%";

export const LINE = { strokeWidth: 2, strokeLinecap: "round" } as const;
/** Dashes for budget and other comparison lines. */
export const DASH = "5 4";

/** Areas fade from the line down to almost nothing. */
export const AREA_OPACITY = { top: 0.35, bottom: 0.03 } as const;

/** Background of preliminary months (after the reporting month). */
export const PRELIMINARY = { fill: "#d98e04", fillOpacity: 0.1, stroke: "none" } as const;

/** An axis that fits the values with some room, not from zero: for lines and areas that are close together. */
export function fittedDomain(values: (number | null)[], room = 0.12): [number, number] {
    const known = values.filter((v): v is number => v !== null);
    if (known.length === 0) return [0, 1];
    const low = Math.min(...known), high = Math.max(...known);
    const pad = (high - low || Math.abs(high) || 1) * room;
    return [low - pad, high + pad];
}
