import { SimpleTable, type Column } from "@/components/kw/simple-table";
import { OCCUPANCY_LABEL, type OccupancyKey } from "@/lib/kw/constants";
import type { Named } from "@/lib/kw/operations";

type Row = Named<OccupancyKey>;

const COLUMNS: Column<Row>[] = [
    { key: "name", label: "Name", value: (r) => r.name },
    { key: "physical", label: OCCUPANCY_LABEL.Physical, kind: "percent", value: (r) => r.values.Physical },
    { key: "leased", label: OCCUPANCY_LABEL.Leased, kind: "percent", value: (r) => r.values.Leased },
    { key: "units", label: OCCUPANCY_LABEL.Units, kind: "count", value: (r) => r.values.Units ?? 0 },
];

export function OccupancyByPropertyTable({ rows, loading, error }: { rows: Row[]; loading?: boolean; error?: string }) {
    return <SimpleTable title="By property" help="Lowest physical occupancy first." columns={COLUMNS} rows={rows} rowKey={(r) => r.code} loading={loading} error={error} />;
}

export function OccupancyByUnitTypeTable({ rows, loading, error }: { rows: Row[]; loading?: boolean; error?: string }) {
    return <SimpleTable title="By unit type" help="Residential unit types." columns={COLUMNS} rows={rows} rowKey={(r) => r.code} loading={loading} error={error} />;
}
