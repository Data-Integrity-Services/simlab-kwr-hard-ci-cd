import { useMemo } from "react";
import { StackedBars } from "@/components/kw/stacked-bars";
import { LEASE_CHART } from "@/lib/kw/chart-data";
import { countTick } from "@/lib/kw/chart-style";
import type { LeasingKey } from "@/lib/kw/constants";
import { formatCount, formatMonth } from "@/lib/kw/format";
import type { MonthRow, Named } from "@/lib/kw/operations";

const LOOK = { series: LEASE_CHART, format: formatCount, kind: "count" as const, tick: countTick };

export function LeasesByMonthChart({ trend, loading }: { trend: MonthRow<"New" | "Renewals">[]; loading: boolean }) {
    const rows = useMemo(() => trend.map((m) => ({ month: m.month, name: formatMonth(m.month).replace(" 20", " "), preliminary: m.preliminary, values: m.values })), [trend]);
    return (
        <StackedBars
            layout="columns"
            title="New leases and renewals, last 13 months"
            help="Each month on its own. Shaded months are preliminary (after the reporting month)."
            rows={rows}
            loading={loading}
            minHeight={320}
            {...LOOK}
        />
    );
}

export function LeasesByPropertyChart({ rows, loading }: { rows: Named<LeasingKey>[]; loading: boolean }) {
    const sorted = useMemo(() => {
        const total = (r: Named<LeasingKey>) => (r.values.New ?? 0) + (r.values.Renewals ?? 0);
        return [...rows].sort((a, b) => total(b) - total(a) || a.name.localeCompare(b.name));
    }, [rows]);
    return <StackedBars layout="rows" title="New leases and renewals by property" help="Most leases first." rows={sorted} loading={loading} {...LOOK} />;
}
