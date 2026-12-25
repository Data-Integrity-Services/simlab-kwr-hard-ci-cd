import { ErrorCard } from "@/components/kw/error-card";
import { PageBody } from "@/components/kw/page-body";
import { PageHeader } from "@/components/kw/page-header";
import { PropertyCountNote } from "@/components/kw/property-count-note";
import { useNoiTrend } from "@/components/kw/trend/data";
import { MonthlyNoiChart, TrailingNoiChart } from "@/components/kw/trend/noi-charts";
import { PAGE_TITLE, TREND_MONTHS } from "@/lib/kw/constants";

/** R-4 Trend: 24 months ending at the selected month. */
export function Trend() {
    const { rows, isLoading, error } = useNoiTrend();
    return (
        <PageBody>
            <PageHeader
                title={PAGE_TITLE.R4}
                help={`NOI against budget for the ${TREND_MONTHS} months up to the selected month. Shaded months are preliminary (after the reporting month).`}
            />
            {error ? (
                <ErrorCard message={error} />
            ) : (
                <>
                    <TrailingNoiChart rows={rows} loading={isLoading} />
                    <MonthlyNoiChart rows={rows} loading={isLoading} />
                    <PropertyCountNote points={rows} />
                </>
            )}
        </PageBody>
    );
}
