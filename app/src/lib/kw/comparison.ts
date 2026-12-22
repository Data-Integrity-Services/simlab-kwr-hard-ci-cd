import type { InteractionEvent } from "@microsoft/fabric-visuals-core";
import { columnIndex, numberOrNull, type TableLike } from "@/lib/kw/dax";
import { labelRepeatedNames } from "@/lib/kw/names";

/** R-3 data shaping (pure, unit tested). */

export interface PropertyRow {
    code: string;
    name: string;
    noi: number | null;
    noiBudget: number | null;
    noiVariance: number | null;
    noiVariancePct: number | null;
    noiMargin: number | null;
}

export function readProperties(t: TableLike | undefined): PropertyRow[] {
    if (!t) return [];
    const c = columnIndex(t, "PropertyCode"), n = columnIndex(t, "PropertyName");
    const a = columnIndex(t, "NOI"), b = columnIndex(t, "NOI budget"), v = columnIndex(t, "NOI variance");
    const vp = columnIndex(t, "NOI variance %"), m = columnIndex(t, "NOI margin");
    const rows = t.rows.map((row) => ({
        code: String(row[c]),
        name: String(row[n]),
        noi: numberOrNull(row[a]),
        noiBudget: numberOrNull(row[b]),
        noiVariance: numberOrNull(row[v]),
        noiVariancePct: numberOrNull(row[vp]),
        noiMargin: numberOrNull(row[m]),
    }));
    return labelRepeatedNames(rows);
}

export type RankOrder = "worst" | "best";

/**
 * Ranked by NOI variance amount (decision Q8). Worst first = most negative first.
 * Properties without a variance go last in both orders; ties sort by name.
 */
export function rankProperties(rows: PropertyRow[], order: RankOrder): PropertyRow[] {
    const dir = order === "worst" ? 1 : -1;
    return [...rows].sort((x, y) => {
        if (x.noiVariance === null || y.noiVariance === null) {
            if (x.noiVariance === y.noiVariance) return x.name.localeCompare(y.name);
            return x.noiVariance === null ? 1 : -1;
        }
        return dir * (x.noiVariance - y.noiVariance) || x.name.localeCompare(y.name);
    });
}

/** Property code from a chart click (a select event with a set predicate on `code`), else null. */
export function clickedCode(events: readonly InteractionEvent[]): string | null {
    for (const e of events) {
        if (e.action !== "select") continue;
        for (const sel of e.selections) {
            for (const p of sel.predicates) {
                if (p.type === "set" && p.fieldId === "code" && !p.excluded) {
                    const v = p.values[0];
                    if (v && v.kind === "value" && v.value !== null && v.value !== undefined) return String(v.value);
                }
            }
        }
    }
    return null;
}
