import { useMemo } from "react";
import { ChartCard } from "@/components/kw/chart";
import { byNameTable, stackedByNameSpec } from "@/lib/kw/charts";
import { FORMAT, TENANT_LABEL, TENANT_SERIES, type ArrearsPropertyKey } from "@/lib/kw/constants";
import type { Named } from "@/lib/kw/operations";

const ALL_ROWS = { disableCategoricalScroll: true, disableLineChartCrosshairTooltip: true };

export function ArrearsByPropertyChart({ rows, loading }: { rows: Named<ArrearsPropertyKey>[]; loading: boolean }) {
    const chart = useMemo(
        () => ({
            spec: stackedByNameSpec(rows.map((r) => r.name), TENANT_SERIES, "Property", "Arrears at month end", "~s", ",.2f"),
            data: byNameTable(
                rows.map((r) => ({ name: r.name, values: { [TENANT_LABEL.current]: r.values.Current, [TENANT_LABEL.former]: r.values.Former } })),
                TENANT_SERIES,
                FORMAT.amount,
            ),
        }),
        [rows],
    );
    return (
        <ChartCard title="Arrears by property" subtitle="Highest total arrears first." loading={loading} {...chart} capabilities={ALL_ROWS} minHeight={Math.max(300, 18 * rows.length + 130)} />
    );
}
