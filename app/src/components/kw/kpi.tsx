import { KpiCard, useCssTheme } from "@microsoft/fabric-visuals";
import { Skeleton } from "@/components/ui/skeleton";
import { AskCard } from "@/components/kw/ask-card";
import { PAGE_TITLES, formatKpiValue, formatOption, type AskContext } from "@/lib/kw/ask";
import { useFilters } from "@/lib/kw/filters";

/** A metric-only KPI card. `value` may be preformatted text ($71.2M) or a number with a model format. */
export function Kpi({
    title,
    subtitle,
    value,
    format,
    subtext,
    pageTitle,
}: {
    title: string;
    subtitle: string;
    value: number | string | null;
    format?: string;
    subtext?: string;
    pageTitle?: string;
}) {
    const theme = useCssTheme();
    const { filters, portfolios, properties, page } = useFilters();
    const context: AskContext = {
        page: pageTitle ?? PAGE_TITLES[page] ?? page,
        metric: title,
        value: formatKpiValue(value, format),
        subtext,
        portfolio: formatOption(filters.portfolio, portfolios, "All portfolios") ?? "All portfolios",
        property: formatOption(filters.property, properties),
        month: filters.month,
        period: page === "R7" ? "Month end" : filters.period,
    };

    return (
        <AskCard title={title} context={context}>
            <KpiCard header={{ title, subtitle }} theme={theme} callout={{ metric: { value, format }, metricSubtext: subtext }} />
        </AskCard>
    );
}

export function KpiRow({ loading, count, children }: { loading: boolean; count: number; children: React.ReactNode }) {
    // 6 cards stay 3 per row below 1536 px so titles are not cut off (R-6, R-7)
    const cols = count >= 6 ? "md:grid-cols-3 2xl:grid-cols-6" : count === 3 ? "md:grid-cols-3" : "md:grid-cols-2 xl:grid-cols-4";
    return (
        <section className={`grid grid-cols-1 gap-4 ${cols}`} aria-label="Key figures">
            {loading ? Array.from({ length: count }, (_, i) => <Skeleton key={i} className="h-28 rounded-xl bg-white" />) : children}
        </section>
    );
}
