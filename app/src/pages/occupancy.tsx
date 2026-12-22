import { ErrorCard } from "@/components/kw/error-card";
import { useOccupancy } from "@/components/kw/occupancy/data";
import { OccupancyKpiCards } from "@/components/kw/occupancy/kpi-cards";
import { OccupancyByPropertyTable, OccupancyByUnitTypeTable } from "@/components/kw/occupancy/tables";
import { OccupancyTrendChart } from "@/components/kw/occupancy/trend-chart";
import { PageBody } from "@/components/kw/page-body";
import { PageHeader } from "@/components/kw/page-header";
import { PAGE_TITLE } from "@/lib/kw/constants";

/** R-5 Occupancy (BR-16/17): residential only, day-weighted over the period. */
export function Occupancy() {
    const { totals, properties, unitTypes, trend, trendLoading, error } = useOccupancy();
    return (
        <PageBody>
            <PageHeader
                title={PAGE_TITLE.R5}
                help="Residential units only (BR-16/17). Physical occupancy = occupied unit-days ÷ total unit-days; Leased % = leased unit-days ÷ total unit-days, over the period."
            />
            {error && <ErrorCard message={error} />}
            <OccupancyKpiCards totals={totals} />
            <div className="grid flex-1 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <OccupancyTrendChart trend={trend} loading={trendLoading} />
                <OccupancyByUnitTypeTable rows={unitTypes} />
            </div>
            <OccupancyByPropertyTable rows={properties} />
        </PageBody>
    );
}
