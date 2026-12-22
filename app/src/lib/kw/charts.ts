import type { VisualizationSpec } from "@microsoft/fabric-visuals";
import type { DataTable } from "@microsoft/fabric-visuals-core";
import { AGE_BUCKETS, COLOURS, FORMAT, TENANT_LABEL, type SeriesDef } from "@/lib/kw/constants";

/**
 * Shared chart specs (app_plan.md sections 6 and 8). Kept apart from the pages so the
 * unit tests can render them headlessly with synthetic numbers.
 */

const AMT = FORMAT.amount;
const ACTUAL_COLOUR = COLOURS.actual;
const BUDGET_COLOUR = COLOURS.budget;
const FAV = COLOURS.favourable;
const UNFAV = COLOURS.unfavourable;

export interface ActualBudgetPoint {
    month: string;
    actual: number | null;
    budget: number | null;
    preliminary: boolean;
}

/**
 * Monthly actual vs budget lines. Actual is navy and budget light blue. Months after the
 * reporting month (Preliminary) are drawn dashed.
 */
export function actualVsBudgetSpec(actualLabel: string, budgetLabel: string, yTitle: string): VisualizationSpec {
    return {
        mark: { type: "line", strokeWidth: 2, point: { filled: true, size: 36 } },
        encoding: {
            x: { field: "month", type: "temporal", timeUnit: "yearmonth", title: null, axis: { format: "%b %y" } },
            y: { field: "value", type: "quantitative", title: yTitle },
            color: {
                field: "series",
                type: "nominal",
                title: null,
                scale: { domain: [actualLabel, budgetLabel], range: [ACTUAL_COLOUR, BUDGET_COLOUR] },
            },
            strokeDash: {
                field: "part",
                type: "nominal",
                title: null,
                scale: { domain: ["Closed", "Preliminary"], range: [[1, 0], [5, 4]] },
            },
            tooltip: [
                { field: "month", type: "temporal", timeUnit: "yearmonth", title: "Month" },
                { field: "series", type: "nominal", title: "Series" },
                { field: "value", type: "quantitative", title: "Amount", format: ",.2f" },
                { field: "status", type: "nominal", title: "Period status" },
            ],
        },
    };
}

/**
 * Long table for `actualVsBudgetSpec`. The preliminary part of each line also gets the
 * last closed month, so the dashed part joins the solid part without a gap.
 */
export function actualVsBudgetTable(points: ActualBudgetPoint[], actualLabel: string, budgetLabel: string): DataTable {
    const rows: unknown[][] = [];
    const lastClosed = [...points].reverse().find((p) => !p.preliminary);
    for (const [series, pick] of [
        [actualLabel, (p: ActualBudgetPoint) => p.actual],
        [budgetLabel, (p: ActualBudgetPoint) => p.budget],
    ] as const) {
        for (const p of points) {
            const status = p.preliminary ? "Preliminary" : "Closed";
            rows.push([p.month, series, pick(p), status, status]);
        }
        if (lastClosed && points.some((p) => p.preliminary)) {
            rows.push([lastClosed.month, series, pick(lastClosed), "Preliminary", "Closed"]);
        }
    }
    return {
        columns: [
            { name: "month", displayName: "Month" },
            { name: "series", displayName: "Series" },
            { name: "value", displayName: "Amount", format: AMT },
            { name: "part", displayName: "Line part" },
            { name: "status", displayName: "Period status" },
        ],
        rows: rows as DataTable["rows"],
    };
}

const NO_AXIS = { labels: false, ticks: false, domain: false, grid: false, title: null } as const;

/**
 * KPI card sparkline: the line only, no axes, labels or grid (the Fabric visuals add
 * axes unless every part is turned off explicitly; `axis: null` is not enough).
 * Preliminary months are dashed.
 */
export const SPARK_SPEC: VisualizationSpec = {
    mark: { type: "line", interpolate: "monotone", strokeWidth: 2, color: ACTUAL_COLOUR },
    encoding: {
        x: { field: "month", type: "temporal", axis: NO_AXIS },
        y: { field: "value", type: "quantitative", axis: NO_AXIS, scale: { zero: false } },
        strokeDash: {
            field: "part",
            type: "nominal",
            legend: null,
            scale: { domain: ["Closed", "Preliminary"], range: [[1, 0], [4, 3]] },
        },
        tooltip: [
            { field: "month", type: "temporal", timeUnit: "yearmonth", title: "Month" },
            { field: "value", type: "quantitative", format: ",.2f" },
            { field: "status", type: "nominal", title: "Period status" },
        ],
    },
};

export function sparkTable(points: { month: string; value: number | null; preliminary?: boolean }[], label: string): DataTable {
    const rows: unknown[][] = points.map((p) => {
        const status = p.preliminary ? "Preliminary" : "Closed";
        return [p.month, p.value, status, status];
    });
    const lastClosed = [...points].reverse().find((p) => !p.preliminary);
    if (lastClosed && points.some((p) => p.preliminary)) rows.push([lastClosed.month, lastClosed.value, "Preliminary", "Closed"]);
    return {
        columns: [
            { name: "month", displayName: "Month" },
            { name: "value", displayName: label, format: AMT },
            { name: "part", displayName: "Line part" },
            { name: "status", displayName: "Period status" },
        ],
        rows: rows as DataTable["rows"],
    };
}

/**
 * Months where the number of properties with actuals changes, e.g. inactive properties
 * that stop reporting after their last closed month. Trends across such a change are not
 * like-for-like, so the charts say so.
 */
export function propertyCountChanges(points: { month: string; properties: number | null }[]): { month: string; from: number; to: number }[] {
    const out: { month: string; from: number; to: number }[] = [];
    let prev: number | null = null;
    for (const p of points) {
        if (p.properties === null) continue;
        if (prev !== null && p.properties !== prev) out.push({ month: p.month, from: prev, to: p.properties });
        prev = p.properties;
    }
    return out;
}

export interface VarianceBar {
    code: string;
    name: string;
    variance: number | null;
}

/** Horizontal bars of NOI variance by property, in the given order; green above budget, red below. */
export function varianceBarSpec(order: string[]): VisualizationSpec {
    return {
        mark: { type: "bar", cornerRadiusEnd: 2, cursor: "pointer" },
        encoding: {
            y: { field: "name", type: "nominal", title: null, sort: order },
            x: { field: "variance", type: "quantitative", title: "NOI variance vs budget" },
            color: {
                condition: { test: "datum.variance < 0", value: UNFAV },
                value: FAV,
            },
            tooltip: [
                { field: "name", type: "nominal", title: "Property" },
                { field: "variance", type: "quantitative", title: "NOI variance", format: ",.2f" },
            ],
        },
    };
}

export function varianceBarTable(bars: VarianceBar[]): DataTable {
    return {
        columns: [
            { name: "code", displayName: "Property code" },
            { name: "name", displayName: "Property" },
            { name: "variance", displayName: "NOI variance", format: AMT },
        ],
        rows: bars.map((b) => [b.code, b.name, b.variance]),
    };
}

// ---------------------------------------------------------------- R-5 / R-6: several monthly lines

/** Monthly lines for several series (percentages by default); preliminary months dashed. */
export function multiLineSpec(series: SeriesDef[], yTitle: string, axisFormat = ".0%", valueFormat = ".1%"): VisualizationSpec {
    return {
        mark: { type: "line", strokeWidth: 2, point: { filled: true, size: 30 } },
        encoding: {
            x: { field: "month", type: "temporal", timeUnit: "yearmonth", title: null, axis: { format: "%b %y" } },
            y: { field: "value", type: "quantitative", title: yTitle, axis: { format: axisFormat }, scale: { zero: false } },
            color: {
                field: "series",
                type: "nominal",
                title: null,
                scale: { domain: series.map((s) => s.label), range: series.map((s) => s.colour) },
                legend: { labelLimit: 0 }, // full names ("Trade-out % (renewal)"), no ellipsis
            },
            strokeDash: {
                field: "part",
                type: "nominal",
                title: null,
                scale: { domain: ["Closed", "Preliminary"], range: [[1, 0], [5, 4]] },
            },
            tooltip: [
                { field: "month", type: "temporal", timeUnit: "yearmonth", title: "Month" },
                { field: "series", type: "nominal", title: "Series" },
                { field: "value", type: "quantitative", title: "Value", format: valueFormat },
                { field: "status", type: "nominal", title: "Period status" },
            ],
        },
    };
}

export interface MonthPoint {
    month: string;
    preliminary: boolean;
    values: Record<string, number | null>;
}

export function multiLineTable(points: MonthPoint[], labels: string[], format = "0.0%"): DataTable {
    const rows: unknown[][] = [];
    const lastClosed = [...points].reverse().find((p) => !p.preliminary);
    const anyPrelim = points.some((p) => p.preliminary);
    for (const label of labels) {
        for (const p of points) {
            const status = p.preliminary ? "Preliminary" : "Closed";
            rows.push([p.month, label, p.values[label] ?? null, status, status]);
        }
        if (lastClosed && anyPrelim) rows.push([lastClosed.month, label, lastClosed.values[label] ?? null, "Preliminary", "Closed"]);
    }
    return {
        columns: [
            { name: "month", displayName: "Month" },
            { name: "series", displayName: "Series" },
            { name: "value", displayName: "Value", format },
            { name: "part", displayName: "Line part" },
            { name: "status", displayName: "Period status" },
        ],
        rows: rows as DataTable["rows"],
    };
}

// ---------------------------------------------------------------- R-7: arrears by age bucket

/** Grouped bars: one group per age bucket, current and former tenants side by side. */
export const BUCKET_BAR_SPEC: VisualizationSpec = {
    mark: { type: "bar", cornerRadiusEnd: 2 },
    encoding: {
        x: { field: "bucket", type: "nominal", title: "Days past due", sort: [...AGE_BUCKETS], axis: { labelAngle: 0 } },
        xOffset: { field: "tenants", type: "nominal", sort: [TENANT_LABEL.current, TENANT_LABEL.former] },
        y: { field: "amount", type: "quantitative", title: "Arrears at month end" },
        color: {
            field: "tenants",
            type: "nominal",
            title: null,
            scale: { domain: [TENANT_LABEL.current, TENANT_LABEL.former], range: [ACTUAL_COLOUR, BUDGET_COLOUR] },
        },
        tooltip: [
            { field: "bucket", type: "nominal", title: "Days past due" },
            { field: "tenants", type: "nominal", title: "Tenants" },
            { field: "amount", type: "quantitative", title: "Arrears", format: ",.2f" },
        ],
    },
};

export function bucketBarTable(rows: { tenants: string; buckets: (number | null)[] }[]): DataTable {
    return {
        columns: [
            { name: "bucket", displayName: "Days past due" },
            { name: "tenants", displayName: "Tenants" },
            { name: "amount", displayName: "Arrears", format: AMT },
        ],
        rows: rows.flatMap((r) => AGE_BUCKETS.map((b, i) => [b, r.tenants, r.buckets[i] ?? null])) as DataTable["rows"],
    };
}

// ---------------------------------------------------------------- one row per property, unit type or portfolio

export interface NamedValues {
    name: string;
    values: Record<string, number | null>;
}

interface ByNameOptions {
    /** Names, top to bottom. */
    order: string[];
    series: SeriesDef[];
    nameTitle: string;
    xTitle: string;
    axisFormat: string;
    valueFormat: string;
}

function byNameSpec(kind: "bars" | "dots", { order, series, nameTitle, xTitle, axisFormat, valueFormat }: ByNameOptions): VisualizationSpec {
    return {
        mark: kind === "bars" ? { type: "bar" } : { type: "point", filled: true, size: 70, opacity: 1 },
        encoding: {
            y: { field: "name", type: "nominal", title: null, sort: order, axis: { labelLimit: 220 } },
            x: { field: "value", type: "quantitative", title: xTitle, axis: { format: axisFormat }, ...(kind === "bars" ? { stack: "zero" as const } : { scale: { zero: false } }) },
            color: {
                field: "series",
                type: "nominal",
                title: null,
                scale: { domain: series.map((s) => s.label), range: series.map((s) => s.colour) },
                legend: { labelLimit: 0, orient: "top" },
            },
            ...(kind === "bars" ? { order: { field: "rank", type: "quantitative" as const } } : {}),
            tooltip: [
                { field: "name", type: "nominal", title: nameTitle },
                { field: "series", type: "nominal", title: "Series" },
                { field: "value", type: "quantitative", title: xTitle, format: valueFormat },
            ],
        },
    };
}

/** Horizontal bars per name, with the series stacked. */
export const stackedByNameSpec = (order: string[], series: SeriesDef[], nameTitle: string, xTitle: string, axisFormat = "~s", valueFormat = ",.0f") =>
    byNameSpec("bars", { order, series, nameTitle, xTitle, axisFormat, valueFormat });

/** One dot per series and name: for shares that are close together, where bars from 0 would all look the same. */
export const dotsByNameSpec = (order: string[], series: SeriesDef[], nameTitle: string, xTitle: string, axisFormat = ".0%", valueFormat = ".1%") =>
    byNameSpec("dots", { order, series, nameTitle, xTitle, axisFormat, valueFormat });

export function byNameTable(rows: NamedValues[], series: SeriesDef[], format: string): DataTable {
    return {
        columns: [
            { name: "name", displayName: "Name" },
            { name: "series", displayName: "Series" },
            { name: "value", displayName: "Value", format },
            { name: "rank", displayName: "Order" },
        ],
        rows: rows.flatMap((r) => series.map((s, i) => [r.name, s.label, r.values[s.label] ?? null, i])) as DataTable["rows"],
    };
}

/** Stacked columns per month. */
export function stackedByMonthSpec(months: string[], series: SeriesDef[], yTitle: string): VisualizationSpec {
    return {
        mark: { type: "bar" },
        encoding: {
            x: { field: "name", type: "nominal", title: null, sort: months, axis: { labelAngle: -45 } },
            y: { field: "value", type: "quantitative", title: yTitle, stack: "zero" },
            color: {
                field: "series",
                type: "nominal",
                title: null,
                scale: { domain: series.map((s) => s.label), range: series.map((s) => s.colour) },
                legend: { labelLimit: 0, orient: "top" },
            },
            order: { field: "rank", type: "quantitative" },
            tooltip: [
                { field: "name", type: "nominal", title: "Month" },
                { field: "series", type: "nominal", title: "Series" },
                { field: "value", type: "quantitative", title: yTitle, format: ",.0f" },
            ],
        },
    };
}
