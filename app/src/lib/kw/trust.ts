import { columnIndex, numberOrNull, type TableLike } from "@/lib/kw/dax";
import { isPlaceholderCode } from "@/lib/kw/operations";

/** Pure readers and formatting for R-8 Data trust (unit tested). */

export type TrustStatus = "Green" | "Amber" | "Red";

export interface TrustRow {
    code: string;
    name: string;
    status: TrustStatus | null;
    reasons: string;
    lastLoad: string | null;
    loadAgeHours: number | null;
    lastLoadStatus: string | null;
    goldRefreshedAt: string | null;
    goldOlder: boolean;
    silverDQ: string | null;
    goldDQ: string | null;
    dqErrors: number;
    dqWarnings: number;
    dqInfo: number;
    openIncidents: number;
    lastClosed: string | null;
    notClosed: number;
    unmappedMTD: number | null;
    snapshotAt: string | null;
}

export interface IssueRow {
    portfolio: string;
    layer: string;
    rule: string;
    check: string;
    entity: string;
    effect: "Failed" | "Warning" | "Info";
    message: string;
    failedRows: number | null;
    checkedRows: number | null;
}

export interface IncidentRow {
    id: string;
    portfolio: string;
    opened: string | null;
    title: string;
    status: string;
}

const text = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v));
/** Date cells arrive as ISO strings ("2026-12-18T08:59:27.677", UTC without a zone) or Date objects. */
const iso = (v: unknown): string | null => (v instanceof Date ? v.toISOString() : text(v));
const status = (v: unknown): TrustStatus | null => (v === "Green" || v === "Amber" || v === "Red" ? v : null);

export function readTrust(t: TableLike | undefined): TrustRow[] {
    if (!t) return [];
    const i = (name: string) => columnIndex(t, name);
    const c = i("PortfolioCode"), n = i("PortfolioName");
    const col = Object.fromEntries(
        ["Status", "Reasons", "LastLoad", "LoadAgeHours", "LastLoadStatus", "GoldRefreshedAt", "GoldOlder", "SilverDQ", "GoldDQ", "DQErrors",
            "DQWarnings", "DQInfo", "OpenIncidents", "LastClosed", "NotClosed", "UnmappedMTD", "SnapshotAt"].map((k) => [k, i(k)]),
    ) as Record<string, number>;
    return t.rows
        .filter((r) => !isPlaceholderCode(r[c]))
        .map((r) => ({
            code: String(r[c]),
            name: String(r[n] ?? r[c]),
            status: status(r[col.Status]),
            reasons: text(r[col.Reasons]) ?? "",
            lastLoad: iso(r[col.LastLoad]),
            loadAgeHours: numberOrNull(r[col.LoadAgeHours]),
            lastLoadStatus: text(r[col.LastLoadStatus]),
            goldRefreshedAt: iso(r[col.GoldRefreshedAt]),
            goldOlder: r[col.GoldOlder] === 1,
            silverDQ: text(r[col.SilverDQ]),
            goldDQ: text(r[col.GoldDQ]),
            dqErrors: numberOrNull(r[col.DQErrors]) ?? 0,
            dqWarnings: numberOrNull(r[col.DQWarnings]) ?? 0,
            dqInfo: numberOrNull(r[col.DQInfo]) ?? 0,
            openIncidents: numberOrNull(r[col.OpenIncidents]) ?? 0,
            lastClosed: iso(r[col.LastClosed]),
            notClosed: numberOrNull(r[col.NotClosed]) ?? 0,
            unmappedMTD: numberOrNull(r[col.UnmappedMTD]),
            snapshotAt: iso(r[col.SnapshotAt]),
        }));
}

const EFFECT_ORDER = { Failed: 0, Warning: 1, Info: 2 } as const;

/** Failed first, then Warning, then Info; then portfolio and rule. */
export function readIssues(t: TableLike | undefined): IssueRow[] {
    if (!t) return [];
    const i = (name: string) => columnIndex(t, name);
    const [p, l, r, ch, e, ef, m, fr, cr] = ["portfolio_id", "layer", "rule_id", "check_name", "entity", "trust_effect", "message", "FailedRows", "CheckedRows"].map(i);
    return t.rows
        .map((row) => ({
            portfolio: String(row[p] ?? ""),
            layer: String(row[l] ?? ""),
            rule: String(row[r] ?? ""),
            check: String(row[ch] ?? ""),
            entity: String(row[e] ?? ""),
            effect: (row[ef] === "Failed" || row[ef] === "Info" ? row[ef] : "Warning") as IssueRow["effect"],
            message: text(row[m]) ?? "",
            failedRows: numberOrNull(row[fr]),
            checkedRows: numberOrNull(row[cr]),
        }))
        .sort((a, b) => EFFECT_ORDER[a.effect] - EFFECT_ORDER[b.effect] || a.portfolio.localeCompare(b.portfolio) || a.rule.localeCompare(b.rule));
}

export function readIncidents(t: TableLike | undefined): IncidentRow[] {
    if (!t) return [];
    const i = (name: string) => columnIndex(t, name);
    const [id, p, o, ti, st] = ["incident_id", "portfolio_id", "opened_date", "title", "status"].map(i);
    return t.rows.map((r) => ({ id: String(r[id]), portfolio: String(r[p]), opened: iso(r[o]), title: String(r[ti] ?? ""), status: String(r[st] ?? "") }));
}

/** Model timestamps are UTC without a zone: read them as UTC and show them in the viewer's time. */
export function formatUtcDateTime(v: string | null, locale?: string, timeZone?: string): string {
    if (!v) return "—";
    const d = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(v) ? v : `${v}Z`);
    if (Number.isNaN(d.getTime())) return "—";
    return new Intl.DateTimeFormat(locale ?? "en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone }).format(d);
}

/** "52 min ago", "3.4 h ago", "2.1 days ago". */
export function formatAge(hours: number | null): string {
    if (hours === null) return "—";
    if (hours < 1) return `${Math.max(0, Math.round(hours * 60))} min ago`;
    if (hours < 48) return `${hours.toFixed(1)} h ago`;
    return `${(hours / 24).toFixed(1)} days ago`;
}

export const STATUS_TONE: Record<TrustStatus, string> = {
    Green: "bg-favourable text-white",
    Amber: "bg-caution text-white",
    Red: "bg-unfavourable text-white",
};

export const EFFECT_TONE: Record<IssueRow["effect"], string> = {
    Failed: "border-unfavourable text-unfavourable",
    Warning: "border-caution text-caution",
    Info: "border-dis-border text-dis-muted-text",
};
