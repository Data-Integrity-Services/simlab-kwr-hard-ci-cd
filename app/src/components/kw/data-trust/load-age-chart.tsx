import { useMemo } from "react";
import { ChartCard } from "@/components/kw/chart";
import type { Block } from "@/components/kw/data-trust/data";
import { byNameTable, stackedByNameSpec } from "@/lib/kw/charts";
import { LOAD_AGE_AMBER, LOAD_AGE_RED, LOAD_AGE_SERIES } from "@/lib/kw/constants";
import type { TrustRow } from "@/lib/kw/trust";

const ALL_ROWS = { disableCategoricalScroll: true, disableLineChartCrosshairTooltip: true };
const band = (hours: number) => LOAD_AGE_SERIES[hours > LOAD_AGE_RED ? 2 : hours > LOAD_AGE_AMBER ? 1 : 0].label;

/** Hours since each portfolio's last successful load; the colour is the limit it has passed. */
export function LoadAgeChart({ rows, isLoading, error }: Block<TrustRow>) {
    const chart = useMemo(() => {
        const known = rows.filter((r) => r.loadAgeHours !== null);
        return {
            spec: stackedByNameSpec(known.map((r) => r.name), LOAD_AGE_SERIES, "Portfolio", "Hours since the last successful load", ",.0f", ",.1f"),
            data: byNameTable(known.map((r) => ({ name: r.name, values: { [band(r.loadAgeHours!)]: r.loadAgeHours } })), LOAD_AGE_SERIES, "#,0.0"),
        };
    }, [rows]);
    if (error || (!isLoading && chart.data.rows.length === 0)) return null;
    return (
        <ChartCard title="Hours since the last successful load" subtitle="Amber over 26 hours, red over 50 hours." loading={isLoading} {...chart} capabilities={ALL_ROWS} minHeight={130 + 32 * Math.max(1, rows.length)} />
    );
}
