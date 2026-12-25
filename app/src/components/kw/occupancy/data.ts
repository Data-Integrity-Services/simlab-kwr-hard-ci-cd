import { useMemo } from "react";
import { useKwQuery } from "@/hooks/use-kw-query";
import { readHeatmap } from "@/lib/kw/chart-data";
import { OCCUPANCY_KEYS } from "@/lib/kw/constants";
import { r5ByPropertyQuery, r5ByUnitTypeQuery, r5HeatmapQuery, r5TotalsQuery, r5TrendQuery } from "@/lib/kw/dax";
import { useFilters } from "@/lib/kw/filters";
import { readByName, readMonths, readRow, sortBy } from "@/lib/kw/operations";

/** R-5 data: totals, 13 months, properties (lowest occupancy first), property by month, and unit types. */
export function useOccupancy() {
    const { filters } = useFilters();
    const on = filters.month !== null;
    const totalsQ = useKwQuery(on ? r5TotalsQuery(filters) : null);
    const propQ = useKwQuery(on ? r5ByPropertyQuery(filters) : null);
    const unitQ = useKwQuery(on ? r5ByUnitTypeQuery(filters) : null);
    const trendQ = useKwQuery(on ? r5TrendQuery(filters) : null);
    const heatQ = useKwQuery(on ? r5HeatmapQuery(filters) : null);
    const totals = useMemo(() => readRow(totalsQ.table, OCCUPANCY_KEYS), [totalsQ.table]);
    const properties = useMemo(
        () => sortBy(readByName(propQ.table, "PropertyCode", "PropertyName", OCCUPANCY_KEYS), (r) => r.values.Physical, "asc"),
        [propQ.table],
    );
    const unitTypes = useMemo(
        () => readByName(unitQ.table, "UnitTypeCode", "UnitTypeDescription", OCCUPANCY_KEYS).sort((a, b) => a.name.localeCompare(b.name)),
        [unitQ.table],
    );
    const trend = useMemo(() => readMonths(trendQ.table, ["Physical", "Leased"] as const), [trendQ.table]);
    const heatmap = useMemo(() => readHeatmap(heatQ.table, properties), [heatQ.table, properties]);
    return {
        totals,
        properties,
        unitTypes,
        trend,
        heatmap,
        heatmapLoading: heatQ.isLoading || propQ.isLoading || !on,
        propertiesLoading: propQ.isLoading || !on,
        unitTypesLoading: unitQ.isLoading || !on,
        trendLoading: trendQ.isLoading || !on,
        error: totalsQ.error ?? propQ.error ?? unitQ.error ?? trendQ.error ?? heatQ.error,
        totalsError: totalsQ.error,
        trendError: trendQ.error,
        heatmapError: heatQ.error ?? propQ.error,
        propertiesError: propQ.error,
        unitTypesError: unitQ.error,
    };
}
