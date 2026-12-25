import { ErrorCard } from "@/components/kw/error-card";
import { MessageCard } from "@/components/kw/message-card";
import { PageBody } from "@/components/kw/page-body";
import { PageHeader } from "@/components/kw/page-header";
import { PropertyBubbleChart } from "@/components/kw/property-comparison/bubble-chart";
import { usePropertyComparison } from "@/components/kw/property-comparison/data";
import { OrderTabs } from "@/components/kw/property-comparison/order-tabs";
import { PropertyTable } from "@/components/kw/property-comparison/property-table";
import { PropertyVarianceChart } from "@/components/kw/property-comparison/variance-chart";
import { Skeleton } from "@/components/ui/skeleton";
import { PAGE_TITLE } from "@/lib/kw/constants";

/** R-3 Property comparison: NOI variance by property, worst first; click to open R-2 for that property. */
export function PropertyComparison() {
    const { rows, order, setOrder, isLoading, error } = usePropertyComparison();
    return (
        <PageBody>
            <PageHeader
                title={PAGE_TITLE.R3}
                help="NOI variance against budget by property, ranked by amount. Click a bubble, a bar or a row to open that property's income statement."
            >
                <OrderTabs order={order} onChange={setOrder} />
            </PageHeader>
            {error ? (
                <ErrorCard message={error} />
            ) : isLoading ? (
                <Skeleton className="h-[480px] rounded-xl bg-white" />
            ) : rows.length === 0 ? (
                <MessageCard>No properties with NOI for this selection.</MessageCard>
            ) : (
                <>
                    <PropertyBubbleChart rows={rows} />
                    <div className="grid flex-1 grid-cols-1 gap-4 2xl:grid-cols-2">
                        <PropertyVarianceChart rows={rows} order={order} />
                        <PropertyTable rows={rows} />
                    </div>
                </>
            )}
        </PageBody>
    );
}
