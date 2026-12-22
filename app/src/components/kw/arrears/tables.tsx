import type { TenantRow } from "@/components/kw/arrears/data";
import { SimpleTable, type Column } from "@/components/kw/simple-table";
import { AGE_BUCKETS, BUCKET_KEYS, TENANT_LABEL, type ArrearsPropertyKey } from "@/lib/kw/constants";
import { formatAmount } from "@/lib/kw/format";
import type { Named } from "@/lib/kw/operations";

const TENANT_COLUMNS: Column<TenantRow>[] = [
    { key: "name", label: "Tenants", render: (r) => r.name },
    ...AGE_BUCKETS.map((b, i) => ({ key: b, label: `${b} days`, numeric: true, render: (r: TenantRow) => formatAmount(r.values[BUCKET_KEYS[i]]) })),
    { key: "total", label: "Total arrears", numeric: true, render: (r) => formatAmount(r.values.TotalArrears) },
    { key: "pd", label: "Past due > 30 days", numeric: true, render: (r) => formatAmount(r.values.PastDue30) },
];

type PropertyRow = Named<ArrearsPropertyKey>;
const PROPERTY_COLUMNS: Column<PropertyRow>[] = [
    { key: "name", label: "Property", render: (r) => r.name },
    { key: "total", label: "Total arrears", numeric: true, render: (r) => formatAmount(r.values.TotalArrears) },
    { key: "cur", label: TENANT_LABEL.current, numeric: true, render: (r) => formatAmount(r.values.Current) },
    { key: "for", label: TENANT_LABEL.former, numeric: true, render: (r) => formatAmount(r.values.Former) },
    { key: "pd", label: "Past due > 30 days", numeric: true, render: (r) => formatAmount(r.values.PastDue30) },
    { key: "pre", label: "Prepays", numeric: true, render: (r) => formatAmount(r.values.Prepays) },
    { key: "pu", label: "Arrears per unit", numeric: true, render: (r) => formatAmount(r.values.PerUnit) },
];

export function ArrearsByAgeTable({ tenants, total }: { tenants: TenantRow[]; total: TenantRow | undefined }) {
    return (
        <SimpleTable
            title="Age buckets"
            subtitle="Current and former tenants separately."
            columns={TENANT_COLUMNS}
            rows={tenants}
            rowKey={(r) => r.name}
            footer={total}
        />
    );
}

export function ArrearsByPropertyTable({ rows }: { rows: PropertyRow[] }) {
    return <SimpleTable title="By property" subtitle="Highest total arrears first." columns={PROPERTY_COLUMNS} rows={rows} rowKey={(r) => r.code} />;
}
