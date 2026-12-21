import { SECTIONS, columnIndex, numberOrNull, type Section, type TableLike } from "@/lib/kw/dax";

/** Shaping of the R-2 income statement rows (kept pure so it can be unit tested). */

export interface Amounts {
    actual: number | null;
    budget: number | null;
    variance: number | null;
    variancePct: number | null;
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

export const SECTION_LABEL: Record<Section, { header: string; total: string }> = {
    "Total revenue": { header: "Revenue", total: "Total revenue" },
    "Total operating expenses": { header: "Operating expenses", total: "Total operating expenses" },
    "Total below the line": { header: "Below the line", total: "Total below the line" },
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

const EMPTY: Amounts = { actual: null, budget: null, variance: null, variancePct: null };

/** Section totals keyed by section; missing sections are blank. */
export function readSections(t: TableLike | undefined): Record<Section, Amounts> {
    const out = { "Total revenue": EMPTY, "Total operating expenses": EMPTY, "Total below the line": EMPTY } as Record<Section, Amounts>;
    if (!t) return out;
    const s = columnIndex(t, "Section");
    for (const row of t.rows) if (isSection(row[s])) out[row[s] as Section] = readAmounts(t, row);
    return out;
}

export function readNoi(t: TableLike | undefined): (Amounts & { unmapped: number | null }) | undefined {
    if (!t || !t.rows[0]) return undefined;
    return { ...readAmounts(t, t.rows[0]), unmapped: numberOrNull(t.rows[0][columnIndex(t, "Unmapped")]) };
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
