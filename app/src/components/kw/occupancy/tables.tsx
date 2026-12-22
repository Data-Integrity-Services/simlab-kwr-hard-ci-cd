import { SimpleTable, type Column } from "@/components/kw/simple-table";
import { OCCUPANCY_LABEL, type OccupancyKey } from "@/lib/kw/constants";
import { formatPercent } from "@/lib/kw/format";
import type { Named } from "@/lib/kw/operations";

type Row = Named<OccupancyKey>;

const COLUMNS: Column<Row>[] = [
    { key: "name", label: "Name", render: (r) => r.name },
    { key: "physical", label: OCCUPANCY_LABEL.Physical, numeric: true, render: (r) => formatPercent(r.values.Physical) },
    { key: "leased", label: OCCUPANCY_LABEL.Leased, numeric: true, render: (r) => formatPercent(r.values.Leased) },
    { key: "units", label: OCCUPANCY_LABEL.Units, numeric: true, render: (r) => (r.values.Units ?? 0).toLocaleString("en-US") },
];

export function OccupancyByPropertyTable({ rows }: { rows: Row[] }) {
    return <SimpleTable title="By property" subtitle="Lowest physical occupancy first." columns={COLUMNS} rows={rows} rowKey={(r) => r.code} />;
}

export function OccupancyByUnitTypeTable({ rows }: { rows: Row[] }) {
    return <SimpleTable title="By unit type" subtitle="Residential unit types." columns={COLUMNS} rows={rows} rowKey={(r) => r.code} />;
}
