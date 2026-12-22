import { Kpi, KpiRow } from "@/components/kw/kpi";
import { FORMAT, OCCUPANCY_LABEL, type OccupancyKey } from "@/lib/kw/constants";
import { useFilters } from "@/lib/kw/filters";
import { formatMonth } from "@/lib/kw/format";

export function OccupancyKpiCards({ totals }: { totals: Record<OccupancyKey, number | null> | undefined }) {
    const { filters } = useFilters();
    const month = filters.month ? formatMonth(filters.month) : "";
    const sub = month && `${filters.period} to ${month}`;
    return (
        <KpiRow loading={!totals} count={3}>
            <Kpi title={OCCUPANCY_LABEL.Physical} subtitle={sub} value={totals?.Physical ?? null} format={FORMAT.percent} />
            <Kpi title={OCCUPANCY_LABEL.Leased} subtitle={sub} value={totals?.Leased ?? null} format={FORMAT.percent} />
            <Kpi title={OCCUPANCY_LABEL.Units} subtitle={month && `at ${month}`} value={totals?.Units ?? null} format={FORMAT.count} />
        </KpiRow>
    );
}
