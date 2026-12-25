import { columnIndex, type TableLike } from "@/lib/kw/dax";

/** Filter options and property labels (pure, unit tested). */

export interface Option {
    value: string;
    label: string;
}

export interface PropertyOption extends Option {
    portfolio: string;
}

/** False for the model's blank row and the UNKNOWN member: neither is a real portfolio or property. */
const isReal = (v: unknown): boolean => v !== null && v !== undefined && String(v).trim() !== "" && v !== "UNKNOWN";

export function readPortfolioOptions(t: TableLike | undefined): Option[] {
    if (!t) return [];
    const c = columnIndex(t, "PortfolioCode"), n = columnIndex(t, "PortfolioName");
    return t.rows.filter((r) => isReal(r[c])).map((r) => ({ value: String(r[c]), label: String(r[n] ?? r[c]) }));
}

export function readPropertyOptions(t: TableLike | undefined): PropertyOption[] {
    if (!t) return [];
    const p = columnIndex(t, "PortfolioCode"), c = columnIndex(t, "PropertyCode"), n = columnIndex(t, "PropertyName");
    return t.rows
        .filter((r) => isReal(r[p]) && isReal(r[c]))
        .map((r) => ({ portfolio: String(r[p]), value: String(r[c]), label: String(r[n] ?? r[c]) }));
}

/** "Name (code)" for names that occur more than once in the list, so a chart keeps them apart. Others stay as they are. */
export function labelRepeatedNames<T extends { code: string; name: string }>(rows: T[]): T[] {
    const seen = new Map<string, number>();
    for (const r of rows) seen.set(r.name, (seen.get(r.name) ?? 0) + 1);
    return rows.map((r) => (seen.get(r.name)! > 1 ? { ...r, name: `${r.name} (${r.code})` } : r));
}
