import { Kpi, KpiRow } from "@/components/kw/kpi";
import { OCCUPANCY_LABEL, type OccupancyKey } from "@/lib/kw/constants";
import { formatCount, formatPercent } from "@/lib/kw/format";

export function OccupancyKpiCards({ totals: t }: { totals: Record<OccupancyKey, number | null> | undefined }) {
    return (
        <KpiRow loading={!t} count={3}>
            <Kpi title={OCCUPANCY_LABEL.Physical} value={formatPercent(t?.Physical)} gauge={{ value: t?.Physical }} />
            <Kpi title={OCCUPANCY_LABEL.Leased} value={formatPercent(t?.Leased)} gauge={{ value: t?.Leased }} />
            <Kpi title={OCCUPANCY_LABEL.Units} period="Month end" value={formatCount(t?.Units)} help="Residential units in the selected month." />
        </KpiRow>
    );
}
