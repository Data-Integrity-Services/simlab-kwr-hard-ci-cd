import { ErrorCard } from "@/components/kw/error-card";
import { useOccupancy } from "@/components/kw/occupancy/data";
import { OccupancyByPropertyChart, OccupancyByUnitTypeChart } from "@/components/kw/occupancy/by-name-charts";
import { OccupancyHeatmap } from "@/components/kw/occupancy/heatmap";
import { OccupancyKpiCards } from "@/components/kw/occupancy/kpi-cards";
import { OccupancyByPropertyTable, OccupancyByUnitTypeTable } from "@/components/kw/occupancy/tables";
import { OccupancyTrendChart } from "@/components/kw/occupancy/trend-chart";
import { PageBody } from "@/components/kw/page-body";
import { PageHeader } from "@/components/kw/page-header";
import { UnlessFailed } from "@/components/kw/unless-failed";
import { PAGE_TITLE } from "@/lib/kw/constants";

/** R-5 Occupancy (BR-16/17): residential only, day-weighted over the period. */
export function Occupancy() {
    const { totals, properties, unitTypes, trend, heatmap, heatmapLoading, propertiesLoading, unitTypesLoading, trendLoading, error, totalsError, trendError, heatmapError, propertiesError, unitTypesError } = useOccupancy();
    return (
        <PageBody>
            <PageHeader
                title={PAGE_TITLE.R5}
                help="Residential units only (BR-16/17). Physical occupancy = occupied unit-days ÷ total unit-days; Leased % = leased unit-days ÷ total unit-days, over the period. For ITD, the data can start later than the financials: only months with occupancy data count."
            />
            {error && <ErrorCard message={error} />}
            <UnlessFailed error={totalsError} what="The key figures">
                <OccupancyKpiCards totals={totals} />
            </UnlessFailed>
            <div className="grid flex-1 grid-cols-1 gap-4 xl:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-4">
                    <UnlessFailed error={trendError} what="The trend">
                        <OccupancyTrendChart trend={trend} loading={trendLoading} />
                    </UnlessFailed>
                    <UnlessFailed error={unitTypesError} what="Unit types">
                        <OccupancyByUnitTypeChart rows={unitTypes} loading={unitTypesLoading} />
                    </UnlessFailed>
                </div>
                <UnlessFailed error={propertiesError} what="Properties">
                    <OccupancyByPropertyChart rows={properties} loading={propertiesLoading} />
                </UnlessFailed>
            </div>
            <UnlessFailed error={heatmapError} what="Occupancy by property and month">
                <OccupancyHeatmap heatmap={heatmap} loading={heatmapLoading} />
            </UnlessFailed>
            <OccupancyByPropertyTable rows={properties} loading={propertiesLoading} error={propertiesError} />
            <OccupancyByUnitTypeTable rows={unitTypes} loading={unitTypesLoading} error={unitTypesError} />
        </PageBody>
    );
}
