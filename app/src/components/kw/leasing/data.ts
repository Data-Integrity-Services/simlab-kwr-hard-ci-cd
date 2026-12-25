import { useMemo } from "react";
import { useKwQuery } from "@/hooks/use-kw-query";
import { LEASING_KEYS } from "@/lib/kw/constants";
import { r6ByPropertyQuery, r6TotalsQuery, r6TrendQuery } from "@/lib/kw/dax";
import { useFilters } from "@/lib/kw/filters";
import { readByName, readMonths, readRow } from "@/lib/kw/operations";

/** R-6 data: totals, 13 months of trade-out and properties by name. */
export function useLeasing() {
    const { filters } = useFilters();
    const on = filters.month !== null;
    const totalsQ = useKwQuery(on ? r6TotalsQuery(filters) : null);
    const propQ = useKwQuery(on ? r6ByPropertyQuery(filters) : null);
    const trendQ = useKwQuery(on ? r6TrendQuery(filters) : null);
    const totals = useMemo(() => readRow(totalsQ.table, LEASING_KEYS), [totalsQ.table]);
    const properties = useMemo(
        () => readByName(propQ.table, "PropertyCode", "PropertyName", LEASING_KEYS).sort((a, b) => a.name.localeCompare(b.name)),
        [propQ.table],
    );
    const trend = useMemo(() => readMonths(trendQ.table, ["New", "Renewals", "TradeOutNew", "TradeOutRenewal", "TradeOutBlended"] as const), [trendQ.table]);
    return { totals, properties, propertiesLoading: propQ.isLoading || !on, trend, trendLoading: trendQ.isLoading || !on, error: totalsQ.error ?? propQ.error ?? trendQ.error, totalsError: totalsQ.error, trendError: trendQ.error, propertiesError: propQ.error };
}
