import { ErrorCard } from "@/components/kw/error-card";
import { SimpleTable } from "@/components/kw/simple-table";
import { LEASE_COLUMNS } from "@/components/kw/vacancy-outlook/columns";
import type { PropertyLeases } from "@/components/kw/vacancy-outlook/data";
import { Skeleton } from "@/components/ui/skeleton";

/** VO_2: the leases of the property chosen in the chart or the Property filter; nothing until one is chosen. */
export function PropertyLeasesTable({ propertyName, rows, isLoading, error, range }: PropertyLeases & { range: string }) {
    if (error) return <ErrorCard what="Leases" message={error} />;
    if (propertyName === null) return null;
    if (isLoading) return <Skeleton className="h-60 rounded-xl bg-white" />;
    return (
        <SimpleTable
            title={`Leases: ${propertyName}`}
            help={`Leases ending ${range}, plus units on notice. ${rows.length.toLocaleString("en-US")} rows, units at risk first.`}
            period={range}
            columns={LEASE_COLUMNS}
            rows={rows}
            rowKey={(r) => r.key}
        />
    );
}
