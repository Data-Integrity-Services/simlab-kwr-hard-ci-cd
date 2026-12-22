import { KpiCard, useCssTheme } from "@microsoft/fabric-visuals";
import { Skeleton } from "@/components/ui/skeleton";

/** A metric-only KPI card. `period` only when it is not the period in the filter bar. `value` may be preformatted text ($71.2M) or a number with a model format. */
export function Kpi({ title, period, value, format, subtext }: { title: string; period?: string; value: number | string | null; format?: string; subtext?: string }) {
    const theme = useCssTheme();
    return <KpiCard header={{ title, subtitle: period }} theme={theme} callout={{ metric: { value, format }, metricSubtext: subtext }} />;
}

/** `narrow`: the row sits in one half of the page, so 2 cards per row. */
export function KpiRow({ loading, count, narrow = false, children }: { loading: boolean; count: number; narrow?: boolean; children: React.ReactNode }) {
    // 6 cards stay 3 per row below 1536 px so titles are not cut off (R-6, R-7)
    const cols = narrow ? "grid-cols-2" : count >= 6 ? "grid-cols-1 md:grid-cols-3 2xl:grid-cols-6" : count === 3 ? "grid-cols-1 md:grid-cols-3" : "grid-cols-1 md:grid-cols-2 xl:grid-cols-4";
    return (
        <section className={`grid gap-4 ${cols}`} aria-label="Key figures">
            {loading ? Array.from({ length: count }, (_, i) => <Skeleton key={i} className="h-28 rounded-xl bg-white" />) : children}
        </section>
    );
}
