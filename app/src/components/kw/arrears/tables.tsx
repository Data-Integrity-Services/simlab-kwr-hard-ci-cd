import type { TenantRow } from "@/components/kw/arrears/data";
import { SimpleTable, type Column } from "@/components/kw/simple-table";
import { AGE_BUCKETS, BUCKET_KEYS, TENANT_LABEL, type ArrearsPropertyKey } from "@/lib/kw/constants";
import type { Named } from "@/lib/kw/operations";

interface AgeRow {
    key: keyof TenantRow["values"];
    label: string;
}
const AGE_ROWS: AgeRow[] = [...BUCKET_KEYS.map((key, i) => ({ key, label: `${AGE_BUCKETS[i]} days` })), { key: "PastDue30", label: "Of which > 30 days" }];

type PropertyRow = Named<ArrearsPropertyKey>;
const PROPERTY_COLUMNS: Column<PropertyRow>[] = [
    { key: "name", label: "Property", value: (r) => r.name },
    { key: "total", label: "Total arrears", kind: "amount", value: (r) => r.values.TotalArrears },
    { key: "cur", label: TENANT_LABEL.current, kind: "amount", value: (r) => r.values.Current },
    { key: "for", label: TENANT_LABEL.former, kind: "amount", value: (r) => r.values.Former },
    { key: "pd", label: "Past due > 30 days", kind: "amount", value: (r) => r.values.PastDue30 },
    { key: "pre", label: "Prepays", kind: "amount", value: (r) => r.values.Prepays },
    { key: "pu", label: "Arrears per unit", kind: "amount", value: (r) => r.values.PerUnit },
];

/** Age buckets as rows, so the table fits under the donut. "All tenants" comes from the model totals. */
export function ArrearsByAgeTable({ tenants, total, loading, error }: { tenants: TenantRow[]; total: TenantRow | undefined; loading?: boolean; error?: string }) {
    const groups = total ? [...tenants, total] : tenants;
    if (!loading && !error && groups.length === 0) return null;
    return (
        <SimpleTable
            title="Age buckets"
            help="The amounts behind the donut, at the selected month end."
            columns={[
                { key: "bucket", label: "Days past due", value: (r) => r.label },
                ...groups.map((g) => ({ key: g.name, label: g.name, kind: "amount" as const, value: (r: AgeRow) => g.values[r.key] })),
            ]}
            rows={error ? [] : AGE_ROWS}
            rowKey={(r) => r.key}
            footer={error ? undefined : { key: "TotalArrears", label: "Total arrears" }}
            loading={loading}
            error={error}
        />
    );
}

export function ArrearsByPropertyTable({ rows, loading, error }: { rows: PropertyRow[]; loading?: boolean; error?: string }) {
    return <SimpleTable title="By property" help="Highest total arrears first." columns={PROPERTY_COLUMNS} rows={rows} rowKey={(r) => r.code} loading={loading} error={error} />;
}
