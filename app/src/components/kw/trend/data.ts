import { useMemo } from "react";
import { useKwQuery } from "@/hooks/use-kw-query";
import { TREND_MONTHS } from "@/lib/kw/constants";
import { columnIndex, monthKey, numberOrNull, r4Query, type TableLike } from "@/lib/kw/dax";
import { useFilters } from "@/lib/kw/filters";

export interface NoiMonth {
    month: string;
    noi: number | null;
    noiBudget: number | null;
    noiT12: number | null;
    noiBudgetT12: number | null;
    properties: number | null;
    preliminary: boolean;
}

export function readNoiMonths(t: TableLike | undefined): NoiMonth[] {
    if (!t) return [];
    const m = columnIndex(t, "MonthDate"), n = columnIndex(t, "NOI"), nb = columnIndex(t, "NOI budget");
    const t12 = columnIndex(t, "NOI T12"), b12 = columnIndex(t, "NOI budget T12"), s = columnIndex(t, "Period status");
    const pc = columnIndex(t, "Properties");
    return t.rows
        .map((row) => ({
            month: monthKey(row[m]) ?? "",
            noi: numberOrNull(row[n]),
            noiBudget: numberOrNull(row[nb]),
            noiT12: numberOrNull(row[t12]),
            noiBudgetT12: numberOrNull(row[b12]),
            properties: numberOrNull(row[pc]),
            preliminary: row[s] === "Preliminary",
        }))
        .filter((r) => r.month !== "");
}

/** R-4 data: the months ending at the selected month. */
export function useNoiTrend() {
    const { filters } = useFilters();
    const q = useKwQuery(filters.month ? r4Query(filters, TREND_MONTHS) : null);
    const rows = useMemo(() => readNoiMonths(q.table), [q.table]);
    return { rows, isLoading: q.isLoading || !filters.month, error: q.error };
}
