import { PageHeader } from "@/components/kw/page-header";
import { ExpiringLeasesChart, PropertyRiskChart, UnitTypeRiskChart } from "@/components/kw/vacancy-outlook/charts";
import { usePropertyLeases, useVacancyOutlook } from "@/components/kw/vacancy-outlook/data";
import { NoticeLine, VacancyKpiCards } from "@/components/kw/vacancy-outlook/kpi-cards";
import { PropertyLeasesTable } from "@/components/kw/vacancy-outlook/leases-table";
import { PAGE_TITLE } from "@/lib/kw/constants";

/** IMP-33 Vacancy outlook: which properties may lose occupancy in the 3 calendar months after the month chosen. */
export function VacancyOutlook() {
    const { range, totals, properties, unitTypes, expiring } = useVacancyOutlook();
    const { pick, ...leases } = usePropertyLeases(properties.rows);
    return (
        <div className="flex flex-col gap-4 p-6">
            <PageHeader
                title={PAGE_TITLE.VO}
                period={false}
                help={`Residential units that may go vacant in the next 3 calendar months${range ? ` (${range})` : ""}. At risk = on notice and not re-let, or lease ending with no renewal recorded.`}
            />
            <VacancyKpiCards {...totals} range={range} />
            <NoticeLine {...totals} />
            <PropertyRiskChart {...properties} onPick={pick} />
            <PropertyLeasesTable {...leases} range={range} />
            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
                <ExpiringLeasesChart {...expiring} />
                <UnitTypeRiskChart {...unitTypes} />
            </div>
        </div>
    );
}
