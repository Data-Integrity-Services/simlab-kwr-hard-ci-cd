import { SimpleTable, type Column } from "@/components/kw/simple-table";
import type { LeasingKey } from "@/lib/kw/constants";
import type { Named } from "@/lib/kw/operations";

type Row = Named<LeasingKey>;

const COLUMNS: Column<Row>[] = [
    { key: "name", label: "Property", value: (r) => r.name },
    { key: "new", label: "New leases", kind: "count", value: (r) => r.values.New ?? 0 },
    { key: "ren", label: "Renewals", kind: "count", value: (r) => r.values.Renewals ?? 0 },
    { key: "ton", label: "Trade-out new", kind: "percent", value: (r) => r.values.TradeOutNew },
    { key: "tor", label: "Trade-out renewal", kind: "percent", value: (r) => r.values.TradeOutRenewal },
    { key: "tob", label: "Trade-out blended", kind: "percent", value: (r) => r.values.TradeOutBlended },
    {
        key: "exc",
        label: "Band exceptions",
        kind: "count",
        value: (r) => r.values.BandExceptions ?? 0,
        className: (r) => ((r.values.BandExceptions ?? 0) > 0 ? "font-semibold text-env-dev" : undefined),
    },
];

export function LeasingByPropertyTable({ rows, loading, error }: { rows: Row[]; loading?: boolean; error?: string }) {
    return <SimpleTable title="By property" help="Band exceptions are highlighted." columns={COLUMNS} rows={rows} rowKey={(r) => r.code} loading={loading} error={error} />;
}
