import { useMemo } from "react";
import { ChartCard } from "@/components/kw/chart";
import { byNameTable, dotsByNameSpec } from "@/lib/kw/charts";
import { FORMAT, OCCUPANCY_LABEL, OCCUPANCY_SERIES, type OccupancyKey } from "@/lib/kw/constants";
import type { Named } from "@/lib/kw/operations";

const ALL_ROWS = { disableCategoricalScroll: true, disableLineChartCrosshairTooltip: true };

function useDots(rows: Named<OccupancyKey>[], nameTitle: string) {
    return useMemo(
        () => ({
            spec: dotsByNameSpec(rows.map((r) => r.name), OCCUPANCY_SERIES, nameTitle, "Share of residential unit-days"),
            data: byNameTable(
                rows.map((r) => ({ name: r.name, values: { [OCCUPANCY_LABEL.Physical]: r.values.Physical, [OCCUPANCY_LABEL.Leased]: r.values.Leased } })),
                OCCUPANCY_SERIES,
                FORMAT.percent,
            ),
        }),
        [rows, nameTitle],
    );
}

export function OccupancyByPropertyChart({ rows, loading }: { rows: Named<OccupancyKey>[]; loading: boolean }) {
    const chart = useDots(rows, "Property");
    return (
        <ChartCard title="Occupancy by property" subtitle="Lowest physical occupancy first." loading={loading} {...chart} capabilities={ALL_ROWS} minHeight={Math.max(300, 18 * rows.length + 130)} />
    );
}

export function OccupancyByUnitTypeChart({ rows, loading }: { rows: Named<OccupancyKey>[]; loading: boolean }) {
    const chart = useDots(rows, "Unit type");
    return <ChartCard title="Occupancy by unit type" subtitle="Residential unit types." loading={loading} {...chart} capabilities={ALL_ROWS} minHeight={320} />;
}
