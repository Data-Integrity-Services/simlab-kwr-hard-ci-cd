import { useMemo } from "react";
import { ChartCard } from "@/components/kw/chart";
import { byNameTable, stackedByMonthSpec, stackedByNameSpec } from "@/lib/kw/charts";
import { FORMAT, LEASE_KIND_SERIES, type LeasingKey } from "@/lib/kw/constants";
import { formatMonth } from "@/lib/kw/format";
import type { MonthRow, Named } from "@/lib/kw/operations";

const ALL_ROWS = { disableCategoricalScroll: true, disableLineChartCrosshairTooltip: true };
const counts = (v: { New: number | null; Renewals: number | null }) => ({ "New leases": v.New, Renewals: v.Renewals });

export function LeasesByMonthChart({ trend, loading }: { trend: MonthRow<"New" | "Renewals">[]; loading: boolean }) {
    const chart = useMemo(() => {
        const rows = trend.map((m) => ({ name: formatMonth(m.month).replace(" 20", " "), values: counts(m.values) }));
        return { spec: stackedByMonthSpec(rows.map((r) => r.name), LEASE_KIND_SERIES, "Leases"), data: byNameTable(rows, LEASE_KIND_SERIES, FORMAT.count) };
    }, [trend]);
    return <ChartCard title="New leases and renewals, last 13 months" subtitle="Each month on its own." loading={loading} {...chart} capabilities={ALL_ROWS} minHeight={320} />;
}

export function LeasesByPropertyChart({ rows, loading }: { rows: Named<LeasingKey>[]; loading: boolean }) {
    const chart = useMemo(() => {
        const total = (r: Named<LeasingKey>) => (r.values.New ?? 0) + (r.values.Renewals ?? 0);
        const sorted = [...rows].sort((a, b) => total(b) - total(a) || a.name.localeCompare(b.name));
        return {
            spec: stackedByNameSpec(sorted.map((r) => r.name), LEASE_KIND_SERIES, "Property", "Leases", ",.0f"),
            data: byNameTable(sorted.map((r) => ({ name: r.name, values: counts(r.values) })), LEASE_KIND_SERIES, FORMAT.count),
        };
    }, [rows]);
    return (
        <ChartCard title="New leases and renewals by property" subtitle="Most leases first." loading={loading} {...chart} capabilities={ALL_ROWS} minHeight={Math.max(300, 18 * rows.length + 130)} />
    );
}
