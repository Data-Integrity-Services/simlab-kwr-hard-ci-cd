import { ArrearsAgeChart } from "@/components/kw/arrears/age-chart";
import { useArrears } from "@/components/kw/arrears/data";
import { ArrearsKpiCards } from "@/components/kw/arrears/kpi-cards";
import { ArrearsByAgeTable, ArrearsByPropertyTable } from "@/components/kw/arrears/tables";
import { ErrorCard } from "@/components/kw/error-card";
import { PageHeader } from "@/components/kw/page-header";
import { PAGE_TITLE } from "@/lib/kw/constants";

/** R-7 Arrears (BR-19): balances at the selected month end; the period tabs do not apply. */
export function Arrears() {
    const { totals, tenants, allTenants, properties, tenantsLoading, error } = useArrears();
    return (
        <div className="flex flex-col gap-4 p-6">
            <PageHeader
                title={PAGE_TITLE.R7}
                period={false}
                help="Unpaid balances at the selected month end (BR-19), never summed over months; the period tabs do not apply. Prepays (credit balances) are shown separately and are not netted against arrears."
            />
            {error && <ErrorCard message={error} />}
            <ArrearsKpiCards totals={totals} />
            {/* Side by side only from 1536 px: the 7-column bucket table needs the full width below that. */}
            <div className="grid grid-cols-1 items-start gap-4 2xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
                <ArrearsAgeChart tenants={tenants} loading={tenantsLoading} />
                <ArrearsByAgeTable tenants={tenants} total={allTenants} />
            </div>
            <ArrearsByPropertyTable rows={properties} />
        </div>
    );
}
