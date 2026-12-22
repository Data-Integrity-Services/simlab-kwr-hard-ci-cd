import { columnIndex, monthKey, numberOrNull, type TableLike } from "@/lib/kw/dax";
import { labelRepeatedNames } from "@/lib/kw/names";

/** Pure readers for R-5 to R-7 results (unit tested). */

/** Reads named result columns as numbers; tolerant of "x", "[x]" and "T[x]" spellings. */
export function readNumbers<K extends string>(t: TableLike, row: unknown[], keys: readonly K[]): Record<K, number | null> {
    const out = {} as Record<K, number | null>;
    for (const k of keys) out[k] = numberOrNull(row[columnIndex(t, k)]);
    return out;
}

export function readRow<K extends string>(t: TableLike | undefined, keys: readonly K[]): Record<K, number | null> | undefined {
    if (!t || !t.rows[0]) return undefined;
    return readNumbers(t, t.rows[0], keys);
}

/** Placeholder members ("UNKNOWN", blank) that count measures with "+ 0" bring into by-property results. */
export const isPlaceholderCode = (code: unknown): boolean => code === null || code === undefined || code === "" || code === "UNKNOWN";

export interface Named<K extends string> {
    code: string;
    name: string;
    values: Record<K, number | null>;
}

export function readByName<K extends string>(t: TableLike | undefined, codeCol: string, nameCol: string, keys: readonly K[]): Named<K>[] {
    if (!t) return [];
    const c = columnIndex(t, codeCol), n = columnIndex(t, nameCol);
    const rows = t.rows
        .filter((row) => !isPlaceholderCode(row[c]))
        .map((row) => ({ code: String(row[c]), name: String(row[n] ?? row[c]), values: readNumbers(t, row, keys) }));
    return labelRepeatedNames(rows); // two properties can share a name; charts and tables must keep them apart
}

export interface MonthRow<K extends string> {
    month: string;
    preliminary: boolean;
    values: Record<K, number | null>;
}

export function readMonths<K extends string>(t: TableLike | undefined, keys: readonly K[]): MonthRow<K>[] {
    if (!t) return [];
    const m = columnIndex(t, "MonthDate"), s = columnIndex(t, "Period status");
    return t.rows
        .map((row) => ({ month: monthKey(row[m]) ?? "", preliminary: row[s] === "Preliminary", values: readNumbers(t, row, keys) }))
        .filter((r) => r.month !== "");
}

/** Sort helper: nulls last, then by value (ascending or descending), ties by name. */
export function sortBy<T extends { name: string }>(rows: T[], pick: (r: T) => number | null, dir: "asc" | "desc"): T[] {
    const d = dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
        const x = pick(a), y = pick(b);
        if (x === null || y === null) return x === y ? a.name.localeCompare(b.name) : x === null ? 1 : -1;
        return d * (x - y) || a.name.localeCompare(b.name);
    });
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
