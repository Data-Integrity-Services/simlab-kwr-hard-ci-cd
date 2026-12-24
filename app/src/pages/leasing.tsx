import { ErrorCard } from "@/components/kw/error-card";
import { useLeasing } from "@/components/kw/leasing/data";
import { LeasingKpiCards } from "@/components/kw/leasing/kpi-cards";
import { LeasesByMonthChart, LeasesByPropertyChart } from "@/components/kw/leasing/lease-count-charts";
import { LeasingByPropertyTable } from "@/components/kw/leasing/property-table";
import { TradeOutChart } from "@/components/kw/leasing/trade-out-chart";
import { PageBody } from "@/components/kw/page-body";
import { PageHeader } from "@/components/kw/page-header";
import { PAGE_TITLE } from "@/lib/kw/constants";

/** R-6 Leasing and trade-out (BR-18): counts for all properties; trade-out from in-band leases only. */
export function Leasing() {
    const { totals, properties, propertiesLoading, trend, trendLoading, error, propertiesError } = useLeasing();
    return (
        <PageBody>
            <PageHeader
                title={PAGE_TITLE.R6}
                help="Trade-out % = average new effective rent ÷ average previous effective rent − 1, using in-band leases only (BR-18). Leases outside the band are band exceptions and are left out of trade-out %. For ITD, the data can start later than the financials: only months with leasing data count."
            />
            {error && <ErrorCard message={error} />}
            <LeasingKpiCards totals={totals} />
            <div className="grid flex-1 grid-cols-1 gap-4 xl:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-4">
                    <TradeOutChart trend={trend} loading={trendLoading} />
                    <LeasesByMonthChart trend={trend} loading={trendLoading} />
                </div>
                <LeasesByPropertyChart rows={properties} loading={propertiesLoading} />
            </div>
            <LeasingByPropertyTable rows={properties} loading={propertiesLoading} error={propertiesError} />
        </PageBody>
    );
}
