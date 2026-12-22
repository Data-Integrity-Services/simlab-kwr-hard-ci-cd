import { ErrorCard } from "@/components/kw/error-card";
import { useOccupancy } from "@/components/kw/occupancy/data";
import { OccupancyKpiCards } from "@/components/kw/occupancy/kpi-cards";
import { OccupancyByPropertyTable, OccupancyByUnitTypeTable } from "@/components/kw/occupancy/tables";
import { OccupancyTrendChart } from "@/components/kw/occupancy/trend-chart";
import { PageHeader } from "@/components/kw/page-header";
import { PAGE_TITLE } from "@/lib/kw/constants";

/** R-5 Occupancy (BR-16/17): residential only, day-weighted over the period. */
export function Occupancy() {
    const { totals, properties, unitTypes, trend, trendLoading, error } = useOccupancy();
    return (
        <div className="flex flex-col gap-4 p-6">
            <PageHeader
                title={PAGE_TITLE.R5}
                help="Residential units only (BR-16/17). Physical occupancy = occupied unit-days ÷ total unit-days; Leased % = leased unit-days ÷ total unit-days, over the period."
            />
            {error && <ErrorCard message={error} />}
            <OccupancyKpiCards totals={totals} />
            <OccupancyTrendChart trend={trend} loading={trendLoading} />
            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
                <OccupancyByPropertyTable rows={properties} />
                <OccupancyByUnitTypeTable rows={unitTypes} />
            </div>
        </div>
    );
}
