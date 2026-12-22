import { ErrorCard } from "@/components/kw/error-card";
import { MessageCard } from "@/components/kw/message-card";
import { PageHeader } from "@/components/kw/page-header";
import { usePropertyComparison } from "@/components/kw/property-comparison/data";
import { OrderTabs } from "@/components/kw/property-comparison/order-tabs";
import { PropertyTable } from "@/components/kw/property-comparison/property-table";
import { PropertyVarianceChart } from "@/components/kw/property-comparison/variance-chart";
import { Skeleton } from "@/components/ui/skeleton";
import { useScopeLabel } from "@/hooks/use-scope-label";
import { PAGE_TITLE } from "@/lib/kw/constants";

/** R-3 Property comparison: NOI variance by property, worst first; click to open R-2 for that property. */
export function PropertyComparison() {
    const scope = useScopeLabel({ ignoreProperty: true });
    const { rows, order, setOrder, isLoading, error } = usePropertyComparison();
    return (
        <div className="flex flex-col gap-4 p-6">
            <PageHeader
                title={PAGE_TITLE.R3}
                scopeOverride={`${scope}, all properties`}
                help="NOI variance against budget by property, ranked by amount. Click a bar or a row to open that property's income statement."
            >
                <OrderTabs order={order} onChange={setOrder} />
            </PageHeader>
            {error && <ErrorCard message={error} />}
            {isLoading ? (
                <Skeleton className="h-[480px] rounded-xl bg-white" />
            ) : rows.length === 0 ? (
                <MessageCard>No properties with NOI for this selection.</MessageCard>
            ) : (
                <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
                    <PropertyVarianceChart rows={rows} order={order} />
                    <PropertyTable rows={rows} />
                </div>
            )}
        </div>
    );
}
