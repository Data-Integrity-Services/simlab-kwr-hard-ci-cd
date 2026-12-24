import { ArrearsAgeChart } from "@/components/kw/arrears/age-chart";
import { ArrearsByPropertyChart } from "@/components/kw/arrears/property-chart";
import { useArrears } from "@/components/kw/arrears/data";
import { ArrearsKpiCards } from "@/components/kw/arrears/kpi-cards";
import { ArrearsByAgeTable, ArrearsByPropertyTable } from "@/components/kw/arrears/tables";
import { ErrorCard } from "@/components/kw/error-card";
import { PageBody } from "@/components/kw/page-body";
import { PageHeader } from "@/components/kw/page-header";
import { PAGE_TITLE } from "@/lib/kw/constants";

/** R-7 Arrears (BR-19): balances at the selected month end. */
export function Arrears() {
    const { totals, tenants, allTenants, properties, propertiesLoading, tenantsLoading, error, tenantsError, propertiesError } = useArrears();
    return (
        <PageBody>
            <PageHeader
                title={PAGE_TITLE.R7}
                help="Unpaid balances at the selected month end (BR-19), never summed over months. Prepays (credit balances) are shown separately and are not netted against arrears."
            />
            {error && <ErrorCard message={error} />}
            <ArrearsKpiCards totals={totals} />
            <div className="grid flex-1 grid-cols-1 gap-4 xl:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-4">
                    <ArrearsAgeChart tenants={tenants} allTenants={allTenants} loading={tenantsLoading} />
                    <ArrearsByAgeTable tenants={tenants} total={allTenants} loading={tenantsLoading} error={tenantsError} />
                </div>
                <ArrearsByPropertyChart rows={properties} loading={propertiesLoading} />
            </div>
            <ArrearsByPropertyTable rows={properties} loading={propertiesLoading} error={propertiesError} />
        </PageBody>
    );
}
