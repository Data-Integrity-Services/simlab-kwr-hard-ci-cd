import { useMemo } from "react";
import { VegaVisual, useCssTheme } from "@microsoft/fabric-visuals";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorCard } from "@/components/kw/error-card";
import { Kpi, KpiRow } from "@/components/kw/kpi";
import { PageHeader } from "@/components/kw/page-header";
import { SimpleTable, type Column } from "@/components/kw/simple-table";
import { useKwQuery } from "@/hooks/use-kw-query";
import { multiLineSpec, multiLineTable } from "@/lib/kw/charts";
import { r5ByPropertyQuery, r5ByUnitTypeQuery, r5TotalsQuery, r5TrendQuery } from "@/lib/kw/dax";
import { useFilters } from "@/lib/kw/filters";
import { formatMonth, formatPercent } from "@/lib/kw/format";
import { readByName, readMonths, readRow, sortBy, type Named } from "@/lib/kw/operations";

const KEYS = ["Physical", "Leased", "Units"] as const;
type K = (typeof KEYS)[number];
const SERIES = [
    { label: "Physical occupancy %", colour: "#22406e" },
    { label: "Leased %", colour: "#2a6fdb" },
];
const SPEC = multiLineSpec(SERIES, "Share of residential unit-days");

const COLUMNS: Column<Named<K>>[] = [
    { key: "name", label: "Name", render: (r) => r.name },
    { key: "physical", label: "Physical occupancy %", numeric: true, render: (r) => formatPercent(r.values.Physical) },
    { key: "leased", label: "Leased %", numeric: true, render: (r) => formatPercent(r.values.Leased) },
    { key: "units", label: "Residential units", numeric: true, render: (r) => (r.values.Units ?? 0).toLocaleString("en-US") },
];

/** R-5 Occupancy (BR-16/17): residential only, day-weighted over the period. */
export function Occupancy() {
    const theme = useCssTheme();
    const { filters } = useFilters();
    const on = filters.month !== null;
    const totalsQ = useKwQuery(on ? r5TotalsQuery(filters) : null);
    const propQ = useKwQuery(on ? r5ByPropertyQuery(filters) : null);
    const unitQ = useKwQuery(on ? r5ByUnitTypeQuery(filters) : null);
    const trendQ = useKwQuery(on ? r5TrendQuery(filters) : null);
    const totals = useMemo(() => readRow(totalsQ.table, KEYS), [totalsQ.table]);
    const props = useMemo(() => sortBy(readByName(propQ.table, "PropertyCode", "PropertyName", KEYS), (r) => r.values.Physical, "asc"), [propQ.table]);
    const units = useMemo(() => readByName(unitQ.table, "UnitTypeCode", "UnitTypeDescription", KEYS).sort((a, b) => a.name.localeCompare(b.name)), [unitQ.table]);
    const trend = useMemo(() => readMonths(trendQ.table, ["Physical", "Leased"] as const), [trendQ.table]);
    const trendData = useMemo(
        () =>
            multiLineTable(
                trend.map((t) => ({ month: t.month, preliminary: t.preliminary, values: { "Physical occupancy %": t.values.Physical, "Leased %": t.values.Leased } })),
                SERIES.map((s) => s.label),
            ),
        [trend],
    );
    const sub = filters.month ? `${filters.period} to ${formatMonth(filters.month)}` : "";
    const error = totalsQ.error ?? propQ.error ?? unitQ.error ?? trendQ.error;

    return (
        <div className="flex flex-col gap-4 p-6">
            <PageHeader
                title="Occupancy"
                help="Residential units only (BR-16/17). Physical occupancy = occupied unit-days ÷ total unit-days; Leased % = leased unit-days ÷ total unit-days, over the period."
            />
            {error && <ErrorCard message={error} />}
            <KpiRow loading={!totals} count={3}>
                <Kpi title="Physical occupancy %" subtitle={sub} value={totals?.Physical ?? null} format="0.0%" />
                <Kpi title="Leased %" subtitle={sub} value={totals?.Leased ?? null} format="0.0%" />
                <Kpi title="Residential units" subtitle={filters.month ? `at ${formatMonth(filters.month)}` : ""} value={totals?.Units ?? null} format="#,0" />
            </KpiRow>
            {trendQ.isLoading || !on ? (
                <Skeleton className="h-80 rounded-xl bg-white" />
            ) : (
                <VegaVisual
                    header={{ title: "Occupancy, last 13 months", subtitle: "Each month on its own. Dashed lines are preliminary months." }}
                    spec={SPEC}
                    data={trendData}
                    theme={theme}
                    style={{ height: 300 }}
                />
            )}
            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
                <SimpleTable title="By property" subtitle="Lowest physical occupancy first." columns={COLUMNS} rows={props} rowKey={(r) => r.code} />
                <SimpleTable title="By unit type" subtitle="Residential unit types." columns={COLUMNS} rows={units} rowKey={(r) => r.code} />
            </div>
        </div>
    );
}
