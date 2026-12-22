import { BRAND } from "@/lib/kw/brand";
import type { Section } from "@/lib/kw/dax";

/** Keys, labels and colours shared by the pages, components and chart specs. Types and values only, no logic. */

// ---------------------------------------------------------------- colours

/** Chart colours. Hex values because the chart specs cannot read CSS variables; the brand ones come from brand.ts. */
export const COLOURS = {
    actual: BRAND.colours["navy-mid"],
    budget: BRAND.colours["blue-light"],
    accent: BRAND.colours.accent,
    favourable: "#1b7f3b",
    unfavourable: "#c0392b",
    amber: "#d98e04",
    notRenewed: BRAND.colours["blue-mid"],
    notKnown: "#6b7584",
} as const;

/** Colours for KPI change text (CSS variables). */
export const CHANGE_COLOUR = {
    favourable: "var(--color-favourable)",
    unfavourable: "var(--color-unfavourable)",
    neutral: "var(--color-dis-muted-text)",
} as const;

// ---------------------------------------------------------------- number formats (model format strings)

export const FORMAT = {
    percent: "0.0%",
    changePercent: "+0.0%;-0.0%;0.0%",
    count: "#,0",
    amount: "#,0.00",
} as const;

// ---------------------------------------------------------------- pages

export const PAGE_TITLE = {
    R1: "Portfolio dashboard",
    R2: "Income statement",
    R3: "Property comparison",
    R4: "Trend",
    R5: "Occupancy",
    R6: "Leasing and trade-out",
    R7: "Arrears",
    R8: "Data trust",
    VO: "Vacancy outlook",
} as const;
export type PageId = keyof typeof PAGE_TITLE;

export interface SeriesDef {
    label: string;
    colour: string;
}

// ---------------------------------------------------------------- R-2 Income statement

export const SECTION_LABEL: Record<Section, { header: string; total: string }> = {
    "Total revenue": { header: "Revenue", total: "Total revenue" },
    "Total operating expenses": { header: "Operating expenses", total: "Total operating expenses" },
    "Total below the line": { header: "Below the line", total: "Total below the line" },
};

// ---------------------------------------------------------------- R-4 Trend

/** Months in the R-4 window (decision Q9). */
export const TREND_MONTHS = 24;

// ---------------------------------------------------------------- R-5 Occupancy

export const OCCUPANCY_KEYS = ["Physical", "Leased", "Units"] as const;
export type OccupancyKey = (typeof OCCUPANCY_KEYS)[number];
export const OCCUPANCY_LABEL: Record<OccupancyKey, string> = { Physical: "Physical occupancy %", Leased: "Leased %", Units: "Residential units" };
export const OCCUPANCY_SERIES: SeriesDef[] = [
    { label: OCCUPANCY_LABEL.Physical, colour: COLOURS.actual },
    { label: OCCUPANCY_LABEL.Leased, colour: COLOURS.accent },
];

// ---------------------------------------------------------------- R-6 Leasing

export const LEASING_KEYS = ["New", "Renewals", "TradeOutNew", "TradeOutRenewal", "TradeOutBlended", "InBand", "BandExceptions"] as const;
export type LeasingKey = (typeof LEASING_KEYS)[number];
export const TRADE_OUT_LABEL = { TradeOutNew: "Trade-out % (new)", TradeOutRenewal: "Trade-out % (renewal)", TradeOutBlended: "Trade-out % (blended)" } as const;
/** Short names: the chart title already says trade-out %. */
export const TRADE_OUT_SERIES: SeriesDef[] = [
    { label: "New", colour: COLOURS.accent },
    { label: "Renewal", colour: COLOURS.budget },
    { label: "Blended", colour: COLOURS.actual },
];

// ---------------------------------------------------------------- R-7 Arrears

export const AGE_BUCKETS = ["0-30", "31-60", "61-90", "Over 90"] as const;
/** Result columns for AGE_BUCKETS, in the same order. */
export const BUCKET_KEYS = ["B0_30", "B31_60", "B61_90", "BOver90"] as const;
export const TENANT_LABEL = { current: "Current tenants", former: "Former tenants" } as const;
export const ARREARS_TOTAL_KEYS = ["TotalArrears", "Current", "Former", "PastDue30", "Prepays", "PerUnit", "Units", ...BUCKET_KEYS] as const;
export const ARREARS_TENANT_KEYS = [...BUCKET_KEYS, "TotalArrears", "PastDue30"] as const;
export const ARREARS_PROPERTY_KEYS = ["TotalArrears", "Current", "Former", "PastDue30", "Prepays", "PerUnit"] as const;
export type ArrearsPropertyKey = (typeof ARREARS_PROPERTY_KEYS)[number];

// ---------------------------------------------------------------- R-8 Data trust

export type TrustStatus = "Green" | "Amber" | "Red";
export type TrustEffect = "Failed" | "Warning" | "Info";

export const STATUS_TONE: Record<TrustStatus, string> = {
    Green: "bg-favourable text-white",
    Amber: "bg-caution text-white",
    Red: "bg-unfavourable text-white",
};

export const EFFECT_TONE: Record<TrustEffect, string> = {
    Failed: "border-unfavourable text-unfavourable",
    Warning: "border-caution text-caution",
    Info: "border-dis-border text-dis-muted-text",
};

export const TRUST_RULE_HELP =
    "Red: latest load failed, no successful load for over 50 h, data quality Failed, or an open incident. " +
    "Amber: data-quality warning, Gold older than Silver, or no successful load for over 26 h. Green: none of these.";

// ---------------------------------------------------------------- IMP-33 Vacancy outlook

/** Limits on [On notice %], agreed 2026-12-22 from the Jun-Oct 2026 distribution over properties. */
export const RED_ABOVE = 0.07;
export const AMBER_ABOVE = 0.055;

export type Band = "red" | "amber" | "none";
export const BANDS: Band[] = ["red", "amber", "none"];
export const BAND_LABEL: Record<Band, string> = { red: "above 7%", amber: "5.5% to 7%", none: "5.5% or less" };
export const BAND_COLOUR: Record<Band, string> = { red: COLOURS.unfavourable, amber: COLOURS.amber, none: COLOURS.actual };

export const RENEWAL_STATUS = ["Renewed", "Not renewed", "Not known yet"] as const;
export type RenewalStatus = (typeof RENEWAL_STATUS)[number];
export const RENEWAL_COLOUR: Record<RenewalStatus, string> = { Renewed: COLOURS.actual, "Not renewed": COLOURS.notRenewed, "Not known yet": COLOURS.notKnown };

// ---------------------------------------------------------------- charts first (UI feedback step 4)

export const LEASE_KIND_SERIES: SeriesDef[] = [
    { label: "New leases", colour: COLOURS.actual },
    { label: "Renewals", colour: COLOURS.budget },
];
export const TENANT_SERIES: SeriesDef[] = [
    { label: TENANT_LABEL.current, colour: COLOURS.actual },
    { label: TENANT_LABEL.former, colour: COLOURS.budget },
];

/** R-8 limits on hours since the last successful load (same as TRUST_RULE_HELP). */
export const LOAD_AGE_AMBER = 26;
export const LOAD_AGE_RED = 50;
export const LOAD_AGE_SERIES: SeriesDef[] = [
    { label: "26 h or less", colour: COLOURS.favourable },
    { label: "over 26 h", colour: COLOURS.amber },
    { label: "over 50 h", colour: COLOURS.unfavourable },
];
