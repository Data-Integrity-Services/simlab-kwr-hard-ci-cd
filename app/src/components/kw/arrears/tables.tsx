import type { TenantRow } from "@/components/kw/arrears/data";
import { SimpleTable, type Column } from "@/components/kw/simple-table";
import { AGE_BUCKETS, BUCKET_KEYS, TENANT_LABEL, type ArrearsPropertyKey } from "@/lib/kw/constants";
import { formatAmount } from "@/lib/kw/format";
import type { Named } from "@/lib/kw/operations";

interface AgeRow {
    key: keyof TenantRow["values"];
    label: string;
}
const AGE_ROWS: AgeRow[] = [...BUCKET_KEYS.map((key, i) => ({ key, label: `${AGE_BUCKETS[i]} days` })), { key: "PastDue30", label: "Of which > 30 days" }];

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

/** Age buckets as rows, so the table fits under the donut. "All tenants" comes from the model totals. */
export function ArrearsByAgeTable({ tenants, total }: { tenants: TenantRow[]; total: TenantRow | undefined }) {
    const groups = total ? [...tenants, total] : tenants;
    if (groups.length === 0) return null;
    return (
        <SimpleTable
            title="Age buckets"
            help="The amounts behind the donut, at the selected month end."
            columns={[
                { key: "bucket", label: "Days past due", render: (r) => r.label },
                ...groups.map((g) => ({ key: g.name, label: g.name, numeric: true, render: (r: AgeRow) => formatAmount(g.values[r.key]) })),
            ]}
            rows={AGE_ROWS}
            rowKey={(r) => r.key}
            footer={{ key: "TotalArrears", label: "Total arrears" }}
        />
    );
}

export function ArrearsByPropertyTable({ rows }: { rows: PropertyRow[] }) {
    return <SimpleTable title="By property" help="Highest total arrears first." columns={PROPERTY_COLUMNS} rows={rows} rowKey={(r) => r.code} />;
}
