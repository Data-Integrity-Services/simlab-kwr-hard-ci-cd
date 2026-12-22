import { SimpleTable, type Column } from "@/components/kw/simple-table";
import type { LeasingKey } from "@/lib/kw/constants";
import { formatPercent } from "@/lib/kw/format";
import type { Named } from "@/lib/kw/operations";

type Row = Named<LeasingKey>;
const count = (v: number | null) => (v ?? 0).toLocaleString("en-US");

const COLUMNS: Column<Row>[] = [
    { key: "name", label: "Property", render: (r) => r.name },
    { key: "new", label: "New leases", numeric: true, render: (r) => count(r.values.New) },
    { key: "ren", label: "Renewals", numeric: true, render: (r) => count(r.values.Renewals) },
    { key: "ton", label: "Trade-out new", numeric: true, render: (r) => formatPercent(r.values.TradeOutNew) },
    { key: "tor", label: "Trade-out renewal", numeric: true, render: (r) => formatPercent(r.values.TradeOutRenewal) },
    { key: "tob", label: "Trade-out blended", numeric: true, render: (r) => formatPercent(r.values.TradeOutBlended) },
    {
        key: "exc",
        label: "Band exceptions",
        numeric: true,
        render: (r) => count(r.values.BandExceptions),
        className: (r) => ((r.values.BandExceptions ?? 0) > 0 ? "font-semibold text-env-dev" : undefined),
    },
];

export function LeasingByPropertyTable({ rows }: { rows: Row[] }) {
    return <SimpleTable title="By property" subtitle="Band exceptions are highlighted." columns={COLUMNS} rows={rows} rowKey={(r) => r.code} />;
}
