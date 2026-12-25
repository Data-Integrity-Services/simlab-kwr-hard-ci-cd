import { SECTIONS, columnIndex, hasLastYear, monthKey, numberOrNull, optional, type Period, type Section, type TableLike } from "@/lib/kw/dax";

/** Shaping of the R-2 income statement rows (kept pure so it can be unit tested). */

export interface Amounts {
    actual: number | null;
    budget: number | null;
    variance: number | null;
    variancePct: number | null;
    /** Same period last year. Blank, with the change, when the data does not cover that whole period (model v7). */
    prior: number | null;
    change: number | null;
    changePct: number | null;
}

export interface StatementLine extends Amounts {
    section: Section;
    code: string;
    description: string;
    sort: number;
    indent: number;
}

/** Revenue and NOI: above budget is favourable. Opex: below budget is favourable. Below the line: no colours (BR-10). */
export type FavourableRule = "higher" | "lower";
export const SECTION_RULE: Record<Section, FavourableRule | null> = {
    "Total revenue": "higher",
    "Total operating expenses": "lower",
    "Total below the line": null,
};

/** 1 favourable, -1 unfavourable, 0 on budget or no variance. */
export function favourable(variance: number | null, rule: FavourableRule): 1 | -1 | 0 {
    if (variance === null || Math.abs(variance) < 0.005) return 0;
    return (rule === "higher" ? variance > 0 : variance < 0) ? 1 : -1;
}

const isSection = (s: unknown): s is Section => typeof s === "string" && (SECTIONS as readonly string[]).includes(s);

function readAmounts(t: TableLike, row: unknown[]): Amounts {
    return {
        actual: numberOrNull(row[columnIndex(t, "Actual")]),
        budget: numberOrNull(row[columnIndex(t, "Budget")]),
        variance: numberOrNull(row[columnIndex(t, "Variance")]),
        variancePct: numberOrNull(row[columnIndex(t, "VariancePct")]),
        prior: numberOrNull(optional(t, row, "Prior")),
        change: numberOrNull(optional(t, row, "Change")),
        changePct: numberOrNull(optional(t, row, "ChangePct")),
    };
}

/** Tree lines grouped by section, in TreeDetailId order. Lines outside the three sections are dropped. */
export function readLines(t: TableLike | undefined): Record<Section, StatementLine[]> {
    const out = { "Total revenue": [], "Total operating expenses": [], "Total below the line": [] } as Record<Section, StatementLine[]>;
    if (!t) return out;
    const s = columnIndex(t, "Section"), c = columnIndex(t, "TreeLineCode"), d = columnIndex(t, "TreeLineDescription");
    const so = columnIndex(t, "Sort"), ind = columnIndex(t, "Indent");
    for (const row of t.rows) {
        const section = row[s];
        if (!isSection(section)) continue;
        out[section].push({
            section,
            code: String(row[c]),
            description: String(row[d]),
            sort: numberOrNull(row[so]) ?? Number.MAX_SAFE_INTEGER,
            indent: numberOrNull(row[ind]) ?? 4,
            ...readAmounts(t, row),
        });
    }
    for (const sec of SECTIONS) out[sec].sort((a, b) => a.sort - b.sort);
    return out;
}

export const NO_AMOUNTS: Amounts = { actual: null, budget: null, variance: null, variancePct: null, prior: null, change: null, changePct: null };

/** Section totals keyed by section; missing sections are blank. */
export function readSections(t: TableLike | undefined): Record<Section, Amounts> {
    const out = { "Total revenue": NO_AMOUNTS, "Total operating expenses": NO_AMOUNTS, "Total below the line": NO_AMOUNTS } as Record<Section, Amounts>;
    if (!t) return out;
    const s = columnIndex(t, "Section");
    for (const row of t.rows) if (isSection(row[s])) out[row[s] as Section] = readAmounts(t, row);
    return out;
}

export interface NoiRow extends Amounts {
    unmapped: number | null;
    /** Properties with actuals in the selected month, and in the same month last year. */
    properties: number | null;
    priorProperties: number | null;
    /** First month for which every selected portfolio has actuals. */
    firstMonth: string | null;
}

export function readNoi(t: TableLike | undefined): NoiRow | undefined {
    const row = t?.rows[0];
    if (!t || !row) return undefined;
    return {
        ...readAmounts(t, row),
        unmapped: numberOrNull(row[columnIndex(t, "Unmapped")]),
        properties: numberOrNull(optional(t, row, "Properties")),
        priorProperties: numberOrNull(optional(t, row, "PriorProperties")),
        firstMonth: monthKey(optional(t, row, "FirstMonth")),
    };
}

/** First and last month of the same period last year; null for ITD, which has none. */
export function priorPeriod(month: string, period: Period): { start: string; end: string } | null {
    if (!hasLastYear(period)) return null;
    const [y, m] = month.split("-").map(Number);
    const key = (year: number, monthIndex: number) => new Date(Date.UTC(year, monthIndex, 1)).toISOString().slice(0, 10);
    const end = key(y - 1, m - 1);
    return { start: period === "MTD" ? end : period === "YTD" ? key(y - 1, 0) : key(y - 1, m - 12), end };
}

// ---------------------------------------------------------------- charts

export interface WaterfallStep {
    label: string;
    kind: "total" | "cost";
    /** The model amount shown. */
    amount: number;
    /** Same period last year and the change, from the model. */
    prior: number | null;
    change: number | null;
    /** Where the bar starts and ends on the axis, low to high. */
    range: [number, number];
}

/** Total revenue, then down by each operating expense line, to NOI. Both totals come from the model, not from the steps. */
export function waterfallSteps(lines: StatementLine[], revenue: Amounts, noi: Amounts): WaterfallStep[] {
    if (revenue.actual === null || noi.actual === null) return [];
    const total = (label: string, a: Amounts, amount: number): WaterfallStep => ({ label, kind: "total", amount, prior: a.prior, change: a.change, range: [Math.min(0, amount), Math.max(0, amount)] });
    const out = [total("Total revenue", revenue, revenue.actual)];
    let level = revenue.actual;
    for (const l of lines) {
        if (!l.actual) continue;
        const next = level - l.actual;
        out.push({ label: l.description, kind: "cost", amount: l.actual, prior: l.prior, change: l.change, range: [Math.min(level, next), Math.max(level, next)] });
        level = next;
    }
    return [...out, total("NOI", noi, noi.actual)];
}

/** The connector lines: the level where one bar ends and the next one starts. */
export function waterfallLinks(steps: WaterfallStep[]): { from: string; to: string; level: number }[] {
    let level = 0;
    return steps.slice(0, -1).map((s, i) => {
        level = s.kind === "total" ? s.amount : level - s.amount;
        return { from: s.label, to: steps[i + 1].label, level };
    });
}

export interface DifferenceBar {
    label: string;
    value: number;
    pct: number | null;
    actual: number | null;
    base: number | null;
    /** 1 favourable, -1 unfavourable, 0 no difference. */
    favourable: 1 | -1 | 0;
}

/** One bar per revenue and opex line, against budget or the same period last year. Below the line is left out (BR-10). */
export function differenceBars(lines: Record<Section, StatementLine[]>, against: "budget" | "prior"): DifferenceBar[] {
    return (["Total revenue", "Total operating expenses"] as const).flatMap((s) =>
        lines[s].flatMap((l) => {
            const value = against === "budget" ? l.variance : l.change;
            if (value === null) return [];
            const pct = against === "budget" ? l.variancePct : l.changePct;
            return [{ label: l.description, value, pct, actual: l.actual, base: l[against], favourable: favourable(value, SECTION_RULE[s] ?? "higher") }];
        }),
    );
}

export interface AccountRow extends Amounts {
    code: string;
    description: string;
}

export function readAccounts(t: TableLike | undefined): AccountRow[] {
    if (!t) return [];
    const c = columnIndex(t, "AccountCode"), d = columnIndex(t, "AccountDescription");
    return t.rows.map((row) => ({ code: String(row[c]), description: String(row[d]), ...readAmounts(t, row) }));
}

/** True when actuals sit on accounts outside the KW tree (more than half a cent). */
export const hasUnmapped = (amount: number | null | undefined): boolean => amount !== null && amount !== undefined && Math.abs(amount) > 0.005;
