import { ErrorCard } from "@/components/kw/error-card";
import { PageHeader } from "@/components/kw/page-header";
import { PropertyCountNote } from "@/components/kw/property-count-note";
import { useNoiTrend } from "@/components/kw/trend/data";
import { MonthlyNoiChart, TrailingNoiChart } from "@/components/kw/trend/noi-charts";
import { PAGE_TITLE, TREND_MONTHS } from "@/lib/kw/constants";

/** R-4 Trend: 24 months ending at the selected month. Uses portfolio, property and month; not the period tabs. */
export function Trend() {
    const { rows, isLoading, error } = useNoiTrend();
    return (
        <div className="flex flex-col gap-4 p-6">
            <PageHeader
                title={PAGE_TITLE.R4}
                period={false}
                help={`NOI against budget for the ${TREND_MONTHS} months up to the selected month. The period tabs do not apply here. Dashed lines are preliminary months.`}
            />
            {error && <ErrorCard message={error} />}
            <TrailingNoiChart rows={rows} loading={isLoading} />
            <MonthlyNoiChart rows={rows} loading={isLoading} />
            <PropertyCountNote points={rows} />
        </div>
    );
}
