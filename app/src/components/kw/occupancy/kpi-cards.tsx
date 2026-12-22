import { Kpi, KpiRow } from "@/components/kw/kpi";
import { FORMAT, OCCUPANCY_LABEL, type OccupancyKey } from "@/lib/kw/constants";

export function OccupancyKpiCards({ totals }: { totals: Record<OccupancyKey, number | null> | undefined }) {
    return (
        <KpiRow loading={!totals} count={3}>
            <Kpi title={OCCUPANCY_LABEL.Physical} value={totals?.Physical ?? null} format={FORMAT.percent} />
            <Kpi title={OCCUPANCY_LABEL.Leased} value={totals?.Leased ?? null} format={FORMAT.percent} />
            <Kpi title={OCCUPANCY_LABEL.Units} value={totals?.Units ?? null} format={FORMAT.count} />
        </KpiRow>
    );
}
