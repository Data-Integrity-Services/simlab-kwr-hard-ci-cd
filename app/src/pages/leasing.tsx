import { ErrorCard } from "@/components/kw/error-card";
import { useLeasing } from "@/components/kw/leasing/data";
import { LeasingKpiCards } from "@/components/kw/leasing/kpi-cards";
import { LeasingByPropertyTable } from "@/components/kw/leasing/property-table";
import { TradeOutChart } from "@/components/kw/leasing/trade-out-chart";
import { PageHeader } from "@/components/kw/page-header";
import { PAGE_TITLE } from "@/lib/kw/constants";

/** R-6 Leasing and trade-out (BR-18): counts for all properties; trade-out from in-band leases only. */
export function Leasing() {
    const { totals, properties, trend, trendLoading, error } = useLeasing();
    return (
        <div className="flex flex-col gap-4 p-6">
            <PageHeader
                title={PAGE_TITLE.R6}
                help="Trade-out % = average new effective rent ÷ average previous effective rent − 1, using in-band leases only (BR-18). Leases outside the band are band exceptions and are left out of trade-out %."
            />
            {error && <ErrorCard message={error} />}
            <LeasingKpiCards totals={totals} />
            <TradeOutChart trend={trend} loading={trendLoading} />
            <LeasingByPropertyTable rows={properties} />
        </div>
    );
}
