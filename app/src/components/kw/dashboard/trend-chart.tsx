import { ChartCard } from "@/components/kw/chart";
import { PropertyCountNote } from "@/components/kw/property-count-note";
import { TREND_SPEC, trendTable, type TrendRow } from "@/lib/kw/r1-visuals";

export function DashboardTrendChart({ trend, loading }: { trend: TrendRow[]; loading: boolean }) {
    return (
        <section aria-label="13-month trend">
            <ChartCard
                title="NOI vs budget, last 13 months"
                subtitle="Monthly NOI. Dashed lines are preliminary months (after the reporting month)."
                loading={loading}
                spec={TREND_SPEC}
                data={trendTable(trend)}
                height={320}
            />
            <PropertyCountNote points={trend} />
        </section>
    );
}
