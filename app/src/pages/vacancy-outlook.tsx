import { PageBody } from "@/components/kw/page-body";
import { PageHeader } from "@/components/kw/page-header";
import { ExportVacancyButton } from "@/components/kw/vacancy-outlook/export-button";
import { ExpiringLeasesChart, PropertyRiskChart, UnitTypeRiskChart } from "@/components/kw/vacancy-outlook/charts";
import { usePropertyLeases, useVacancyOutlook } from "@/components/kw/vacancy-outlook/data";
import { VacancyKpiCards } from "@/components/kw/vacancy-outlook/kpi-cards";
import { PropertyLeasesTable } from "@/components/kw/vacancy-outlook/leases-table";
import { PAGE_TITLE } from "@/lib/kw/constants";

/** IMP-33 Vacancy outlook: which properties may lose occupancy in the 3 calendar months after the reporting month (IMP-69: no Month filter). */
export function VacancyOutlook() {
    const { range, totals, properties, unitTypes, expiring } = useVacancyOutlook();
    const { pick, ...leases } = usePropertyLeases(properties.rows);
    return (
        <PageBody>
            <PageHeader
                title={PAGE_TITLE.VO}
                help={`Residential units that may go vacant in the 3 calendar months after the reporting month${range ? ` (${range})` : ""}. At risk = on notice and not re-let, or lease ending with no renewal recorded.`}
            >
                <ExportVacancyButton totals={totals} properties={properties} unitTypes={unitTypes} expiring={expiring} />
            </PageHeader>
            <VacancyKpiCards {...totals} range={range} />
            <div className="grid flex-1 grid-cols-1 gap-4 xl:grid-cols-2">
                <PropertyRiskChart {...properties} onPick={pick} />
                <div className="flex min-w-0 flex-col gap-4">
                    <ExpiringLeasesChart {...expiring} />
                    <UnitTypeRiskChart {...unitTypes} />
                </div>
            </div>
            <PropertyLeasesTable {...leases} range={range} />
        </PageBody>
    );
}
