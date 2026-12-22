import { ErrorCard } from "@/components/kw/error-card";
import { MessageCard } from "@/components/kw/message-card";
import { SimpleTable, type Column } from "@/components/kw/simple-table";
import type { PropertyLeases } from "@/components/kw/vacancy-outlook/data";
import { Skeleton } from "@/components/ui/skeleton";
import { formatAmount } from "@/lib/kw/format";
import type { LeaseRow } from "@/lib/kw/vacancy";

const COLUMNS: Column<LeaseRow>[] = [
    { key: "unit", label: "Unit", render: (r) => r.unit },
    { key: "type", label: "Unit type", render: (r) => r.unitType },
    { key: "start", label: "Lease start", render: (r) => r.leaseStart ?? "—" },
    { key: "end", label: "Lease end", render: (r) => r.leaseEnd ?? "not in these 3 months" },
    { key: "renewal", label: "Renewal", render: (r) => r.renewal ?? "—" },
    { key: "notice", label: "On notice, not re-let", render: (r) => (r.onNotice ? "Yes" : "No"), className: (r) => (r.onNotice ? "font-semibold" : undefined) },
    { key: "risk", label: "At risk", render: (r) => (r.atRisk ? "Yes" : "No") },
    { key: "rent", label: "Rent at risk per month", numeric: true, render: (r) => formatAmount(r.rent) },
];

/** VO_2: the leases of the property chosen in the chart or the Property filter. */
export function PropertyLeasesTable({ propertyName, rows, isLoading, error, range }: PropertyLeases & { range: string }) {
    if (error) return <ErrorCard what="Leases" message={error} />;
    if (propertyName === null) return <MessageCard>Click a property in the chart, or choose one in the Property filter, to see its leases.</MessageCard>;
    if (isLoading) return <Skeleton className="h-60 rounded-xl bg-white" />;
    return (
        <SimpleTable
            title={`Leases: ${propertyName}`}
            subtitle={`Leases ending ${range}, plus units on notice. ${rows.length.toLocaleString("en-US")} rows, units at risk first.`}
            columns={COLUMNS}
            rows={rows}
            rowKey={(r) => r.key}
        />
    );
}
