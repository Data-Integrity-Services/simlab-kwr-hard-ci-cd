import type { VisualizationSpec } from "@microsoft/fabric-visuals";
import type { DataTable } from "@microsoft/fabric-visuals-core";
import { columnIndex, monthKey, numberOrNull, optional, type TableLike } from "@/lib/kw/dax";
import { AMBER_ABOVE, BANDS, BAND_COLOUR, BAND_LABEL, RED_ABOVE, RENEWAL_COLOUR, RENEWAL_STATUS, type Band, type RenewalStatus } from "@/lib/kw/constants";
import { formatCount, formatMonth, formatPercent } from "@/lib/kw/format";
import { labelRepeatedNames } from "@/lib/kw/names";
import { sortBy } from "@/lib/kw/operations";

/** IMP-33 Vacancy outlook: readers, colour limits and chart specs (pure, unit tested). */

export const noticeBand = (onNotice: number | null | undefined): Band =>
    onNotice === null || onNotice === undefined ? "none" : onNotice > RED_ABOVE ? "red" : onNotice > AMBER_ABOVE ? "amber" : "none";

const num = (t: TableLike, row: unknown[], name: string) => numberOrNull(optional(t, row, name));
const text = (t: TableLike, row: unknown[], name: string): string | null => {
    const v = optional(t, row, name);
    return typeof v === "string" && v !== "" ? v : null;
};
/** yyyy-mm-dd from a date cell, without a time-zone shift. */
export const dayKey = (v: unknown): string | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

export interface RiskRow {
    code: string;
    name: string;
    vacancyRisk: number | null;
    onNotice: number | null;
    atRisk: number | null;
    notice: number | null;
    expiringOnly: number | null;
    units: number | null;
    rent: number | null;
}

const riskValues = (t: TableLike, row: unknown[]) => ({
    vacancyRisk: num(t, row, "VacancyRisk"),
    onNotice: num(t, row, "OnNotice"),
    atRisk: num(t, row, "AtRisk"),
    notice: num(t, row, "Notice"),
    expiringOnly: num(t, row, "ExpiringOnly"),
    units: num(t, row, "Units"),
    rent: num(t, row, "Rent"),
});

/** Highest vacancy risk first. Rows without residential units are dropped; repeated names get their code. */
export function readRisk(t: TableLike | undefined, codeCol: string, nameCol: string): RiskRow[] {
    if (!t) return [];
    const c = columnIndex(t, codeCol), n = columnIndex(t, nameCol);
    const rows = t.rows
        .map((row) => ({ code: String(row[c] ?? ""), name: String(row[n] ?? row[c] ?? ""), ...riskValues(t, row) }))
        .filter((r) => r.code !== "" && (r.units ?? 0) > 0);
    return sortBy(labelRepeatedNames(rows), (r) => r.vacancyRisk, "desc");
}

export interface Totals extends Omit<RiskRow, "code" | "name"> {
    expiring: number | null;
    renewalSecured: number | null;
    renewalNote: string | null;
    monthToMonth: number | null;
}

export function readTotals(t: TableLike | undefined): Totals | undefined {
    const row = t?.rows[0];
    if (!t || !row) return undefined;
    return {
        ...riskValues(t, row),
        expiring: num(t, row, "Expiring"),
        renewalSecured: num(t, row, "RenewalSecured"),
        renewalNote: text(t, row, "RenewalNote"),
        monthToMonth: num(t, row, "MonthToMonth"),
    };
}

/** On notice %, what the colours mean, the month-to-month count and how complete the renewals are (tooltip text). */
export function noticeText(t: Pick<Totals, "onNotice" | "monthToMonth" | "renewalNote">): string {
    const incomplete = t.renewalNote === "not known yet" || t.renewalNote?.startsWith("known to");
    return [
        `On notice: ${formatPercent(t.onNotice)} of units. The colours on this page use this figure only: red above 7%, amber above 5.5%.`,
        `Month-to-month leases: ${formatCount(t.monthToMonth)}, not in units at risk.`,
        incomplete
            ? `Renewals are ${t.renewalNote}; later leases count as at risk, so Vacancy risk % is likely too high.`
            : "For past months, renewals include what was recorded later.",
    ].join(" ");
}

// ---------------------------------------------------------------- expiring leases by month

export interface ExpiringMonth {
    month: string;
    counts: Record<RenewalStatus, number>;
}

/** The n months after a yyyy-mm-01 key. */
export function monthsAfter(month: string, n = 3): string[] {
    const [y, m] = month.split("-").map(Number);
    return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m + i, 1)).toISOString().slice(0, 10));
}

/** Always 3 months, also when a month has no expiring lease. */
export function readExpiring(t: TableLike | undefined, month: string | null): ExpiringMonth[] {
    if (!t || !month) return [];
    const out = monthsAfter(month).map((m) => ({ month: m, counts: { Renewed: 0, "Not renewed": 0, "Not known yet": 0 } }));
    const e = columnIndex(t, "LeaseEndDate");
    for (const row of t.rows) {
        const hit = out.find((o) => o.month === monthKey(row[e]));
        if (!hit) continue;
        hit.counts.Renewed += num(t, row, "Renewed") ?? 0;
        hit.counts["Not renewed"] += num(t, row, "NotRenewed") ?? 0;
        hit.counts["Not known yet"] += num(t, row, "NotKnown") ?? 0;
    }
    return out;
}

export function expiringSpec(months: string[]): VisualizationSpec {
    return {
        mark: { type: "bar" },
        encoding: {
            x: { field: "month", type: "nominal", title: "Lease end month", sort: months.map(formatMonth), axis: { labelAngle: 0 } },
            y: { field: "leases", type: "quantitative", title: "Leases", stack: "zero" },
            color: {
                field: "status",
                type: "nominal",
                title: null,
                scale: { domain: [...RENEWAL_STATUS], range: RENEWAL_STATUS.map((s) => RENEWAL_COLOUR[s]) },
                legend: { labelLimit: 0 },
            },
            order: { field: "rank", type: "quantitative" },
            tooltip: [
                { field: "month", type: "nominal", title: "Lease end month" },
                { field: "status", type: "nominal", title: "Renewal" },
                { field: "leases", type: "quantitative", title: "Leases", format: ",.0f" },
            ],
        },
    };
}

export function expiringTable(rows: ExpiringMonth[]): DataTable {
    return {
        columns: [
            { name: "month", displayName: "Lease end month" },
            { name: "status", displayName: "Renewal" },
            { name: "leases", displayName: "Leases", format: "#,0" },
            { name: "rank", displayName: "Order" },
        ],
        rows: rows.flatMap((r) => RENEWAL_STATUS.map((s, i) => [formatMonth(r.month), s, r.counts[s], i])) as DataTable["rows"],
    };
}

// ---------------------------------------------------------------- vacancy risk bars (properties and unit types)

/** Horizontal bars of Vacancy risk %, in the given order. The colour is the On notice % band only. */
export function riskBarSpec(order: string[], nameTitle: string, clickable: boolean): VisualizationSpec {
    return {
        mark: { type: "bar", cornerRadiusEnd: 2, ...(clickable ? { cursor: "pointer" } : {}) },
        encoding: {
            y: { field: "name", type: "nominal", title: null, sort: order, axis: { labelLimit: 220 } },
            x: { field: "risk", type: "quantitative", title: "Vacancy risk %", stack: null, axis: { format: ".0%" }, scale: { zero: true } },
            color: {
                field: "band",
                type: "nominal",
                title: null,
                scale: { domain: BANDS.map((b) => BAND_LABEL[b]), range: BANDS.map((b) => BAND_COLOUR[b]) },
                legend: { labelLimit: 0, orient: "top" },
            },
            tooltip: [
                { field: "name", type: "nominal", title: nameTitle },
                { field: "risk", type: "quantitative", title: "Vacancy risk %", format: ".1%" },
                { field: "onNotice", type: "quantitative", title: "On notice %", format: ".1%" },
                { field: "atRisk", type: "quantitative", title: "Units at risk", format: ",.0f" },
                { field: "notice", type: "quantitative", title: "of which on notice", format: ",.0f" },
                { field: "units", type: "quantitative", title: "Residential units", format: ",.0f" },
                { field: "rent", type: "quantitative", title: "Rent at risk per month", format: "$,.0f" },
            ],
        },
    };
}

export function riskBarTable(rows: RiskRow[]): DataTable {
    return {
        columns: [
            { name: "code", displayName: "Code" },
            { name: "name", displayName: "Name" },
            { name: "risk", displayName: "Vacancy risk %", format: "0.0%" },
            { name: "band", displayName: "On notice" },
            { name: "onNotice", displayName: "On notice %", format: "0.0%" },
            { name: "atRisk", displayName: "Units at risk", format: "#,0" },
            { name: "notice", displayName: "Units on notice", format: "#,0" },
            { name: "units", displayName: "Residential units", format: "#,0" },
            { name: "rent", displayName: "Rent at risk", format: "#,0.00" },
        ],
        rows: rows.map((r) => [r.code, r.name, r.vacancyRisk, BAND_LABEL[noticeBand(r.onNotice)], r.onNotice, r.atRisk, r.notice, r.units, r.rent]),
    };
}

// ---------------------------------------------------------------- one property's leases

export interface LeaseRow {
    key: string;
    unit: string;
    unitType: string;
    leaseStart: string | null;
    leaseEnd: string | null;
    /** null = no lease ending in the window (the unit is listed because it is on notice). */
    renewal: RenewalStatus | null;
    onNotice: boolean;
    atRisk: boolean;
    /** Monthly rent at risk, on the unit's first row only, so the column adds up to the property's total. */
    rent: number | null;
}

/** One row per expiring lease, plus one per unit on notice without an expiring lease. At-risk units first, then by end date. */
export function readLeases(units: TableLike | undefined, leases: TableLike | undefined): LeaseRow[] {
    if (!units || !leases) return [];
    const lk = columnIndex(leases, "UnitKey"), le = columnIndex(leases, "LeaseEndDate"), ls = columnIndex(leases, "LeaseStartDate"), id = columnIndex(leases, "LeaseKey");
    const byUnit = new Map<string, unknown[][]>();
    for (const r of leases.rows) byUnit.set(String(r[lk]), [...(byUnit.get(String(r[lk])) ?? []), r]);
    const uk = columnIndex(units, "UnitKey"), uc = columnIndex(units, "UnitCode"), ut = columnIndex(units, "UnitTypeDescription");
    const out = units.rows.flatMap((u): LeaseRow[] => {
        const atRisk = (num(units, u, "AtRisk") ?? 0) > 0;
        const base = { unit: String(u[uc]), unitType: String(u[ut] ?? ""), onNotice: (num(units, u, "Notice") ?? 0) > 0, atRisk };
        const rent = atRisk ? num(units, u, "Rent") : null;
        const own = byUnit.get(String(u[uk])) ?? [];
        if (own.length === 0) return [{ ...base, key: `u${String(u[uk])}`, leaseStart: null, leaseEnd: null, renewal: null, rent }];
        return own.map((l, i) => ({
            ...base,
            key: `l${String(l[id])}`,
            leaseStart: dayKey(l[ls]),
            leaseEnd: dayKey(l[le]),
            renewal: (num(leases, l, "Renewed") ?? 0) > 0 ? "Renewed" : (num(leases, l, "NotKnown") ?? 0) > 0 ? "Not known yet" : "Not renewed",
            rent: i === 0 ? rent : null,
        }));
    });
    return out.sort(
        (a, b) =>
            Number(b.atRisk) - Number(a.atRisk) ||
            Number(b.onNotice) - Number(a.onNotice) ||
            (a.leaseEnd ?? "").localeCompare(b.leaseEnd ?? "") ||
            a.unit.localeCompare(b.unit),
    );
}
