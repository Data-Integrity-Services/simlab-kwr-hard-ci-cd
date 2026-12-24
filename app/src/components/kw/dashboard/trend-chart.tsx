import { useMemo } from "react";
import { MonthChart } from "@/components/kw/month-chart";
import { PropertyCountNote } from "@/components/kw/property-count-note";
import { NOI_SERIES, monthlyNoi } from "@/lib/kw/chart-data";
import { moneyTick } from "@/lib/kw/chart-style";
import { formatAmount } from "@/lib/kw/format";
import type { TrendRow } from "@/lib/kw/r1-visuals";

export function DashboardTrendChart({ trend, loading }: { trend: TrendRow[]; loading: boolean }) {
    const rows = useMemo(() => monthlyNoi(trend), [trend]);
    return (
        <section className="flex flex-1 flex-col" aria-label="13-month trend">
            <MonthChart
                title="NOI vs budget, last 13 months"
                help="NOI for each single month. Shaded months are preliminary (after the reporting month)."
                rows={rows}
                series={NOI_SERIES}
                loading={loading}
                minHeight={320}
                format={formatAmount}
                kind="amount"
                tick={moneyTick}
                className="flex-1"
            />
            <PropertyCountNote points={trend} />
        </section>
    );
}
