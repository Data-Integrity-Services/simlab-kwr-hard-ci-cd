import { useMemo } from "react";
import { ChartCard } from "@/components/kw/chart";
import { multiLineSpec, multiLineTable } from "@/lib/kw/charts";
import { OCCUPANCY_LABEL, OCCUPANCY_SERIES } from "@/lib/kw/constants";
import type { MonthRow } from "@/lib/kw/operations";

const SPEC = multiLineSpec(OCCUPANCY_SERIES, "Share of residential unit-days");

export function OccupancyTrendChart({ trend, loading }: { trend: MonthRow<"Physical" | "Leased">[]; loading: boolean }) {
    const data = useMemo(
        () =>
            multiLineTable(
                trend.map((t) => ({ ...t, values: { [OCCUPANCY_LABEL.Physical]: t.values.Physical, [OCCUPANCY_LABEL.Leased]: t.values.Leased } })),
                OCCUPANCY_SERIES.map((s) => s.label),
            ),
        [trend],
    );
    return (
        <ChartCard
            title="Occupancy, last 13 months"
            subtitle="Each month on its own. Dashed lines are preliminary months."
            loading={loading}
            spec={SPEC}
            data={data}
            minHeight={300}
        />
    );
}
