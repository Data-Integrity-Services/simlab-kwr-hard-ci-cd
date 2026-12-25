import { BRAND } from "@/lib/kw/brand";
import { formatMoneyShort } from "@/lib/kw/format";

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
/** For bars that start at zero: only the far end is round, also for negative bars. */
export const END_RADIUS: [number, number, number, number] = [0, BAR_RADIUS, BAR_RADIUS, 0];
export const BAR_GAP = "24%";

export const LINE = { strokeWidth: 2, strokeLinecap: "round" } as const;
/** Dashes for budget and other comparison lines. */
export const DASH = "5 4";

/** Areas fade from the line down to almost nothing. */
export const AREA_OPACITY = { top: 0.35, bottom: 0.03 } as const;

/** Background of preliminary months (after the reporting month). */
export const PRELIMINARY = { fill: BRAND.colours.grey, fillOpacity: 0.14, stroke: "none" } as const;

/** White edge between stacked parts, and around dots and bubbles that overlap. */
export const GAP = { stroke: "#ffffff", strokeWidth: 1 } as const;

export interface FittedAxis {
    domain: [number, number];
    ticks: number[];
}

/**
 * Round tick values that fit the data, not from zero unless `zero`: monthly amounts and shares lie close
 * together, and from zero every line would look flat. The charts say so in their (i).
 */
export function fittedAxis(values: (number | null)[], { zero = false, steps = 4 }: { zero?: boolean; steps?: number } = {}): FittedAxis {
    const known = values.filter((v): v is number => v !== null && Number.isFinite(v));
    if (known.length === 0) return { domain: [0, 1], ticks: [0, 1] };
    let low = Math.min(...known), high = Math.max(...known);
    if (zero) [low, high] = [Math.min(0, low), Math.max(0, high)];
    if (low === high) [low, high] = low === 0 ? [0, 1] : [low - Math.abs(low) * 0.05, high + Math.abs(high) * 0.05];
    const rough = (high - low) / steps, power = 10 ** Math.floor(Math.log10(rough));
    const step = ([1, 2, 2.5, 5, 10].find((m) => m * power >= rough * 0.999) ?? 10) * power;
    const first = Math.floor(low / step + 1e-9), last = Math.ceil(high / step - 1e-9);
    const ticks = Array.from({ length: last - first + 1 }, (_, n) => Number(((first + n) * step).toPrecision(12)));
    return { domain: [ticks[0], ticks[ticks.length - 1]], ticks };
}

/** Tick labels with as few decimals as keep every label different. */
export function tickLabels(ticks: number[], format: (v: number, decimals: number) => string): (v: number) => string {
    const d = [0, 1, 2, 3].find((n) => new Set(ticks.map((t) => format(t, n))).size === ticks.length) ?? 3;
    return (v) => format(v, d);
}
export const moneyTick = (v: number, decimals: number): string => formatMoneyShort(v, { decimals });
export const percentTick = (v: number, decimals: number): string => `${(v * 100).toFixed(decimals)}%`;

export const countTick = (v: number, decimals: number): string => v.toLocaleString("en-US", { maximumFractionDigits: decimals });

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** One hue from pale (0) to the brand navy (1), for amounts in order: heatmap cells and age buckets. */
export function shade(t: number): string {
    const from = rgb("#e6eefa"), to = rgb(BRAND.colours["navy-mid"]), at = Math.min(1, Math.max(0, t));
    return `rgb(${from.map((v, i) => Math.round(v + (to[i] - v) * at)).join(", ")})`;
}
