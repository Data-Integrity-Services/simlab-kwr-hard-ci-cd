import { useMemo } from "react";
import { VegaVisual, useCssTheme } from "@microsoft/fabric-visuals";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorCard } from "@/components/kw/error-card";
import { Kpi, KpiRow } from "@/components/kw/kpi";
import { PageHeader } from "@/components/kw/page-header";
import { SimpleTable, type Column } from "@/components/kw/simple-table";
import { useKwQuery } from "@/hooks/use-kw-query";
import { AGE_BUCKETS, BUCKET_BAR_SPEC, bucketBarTable } from "@/lib/kw/charts";
import { columnIndex, r7ByPropertyQuery, r7ByTenantQuery, r7TotalsQuery } from "@/lib/kw/dax";
import { useFilters } from "@/lib/kw/filters";
import { formatAmount, formatMoneyShort, formatMonth } from "@/lib/kw/format";
import { readByName, readNumbers, readRow, sortBy, type Named } from "@/lib/kw/operations";

const BUCKET_KEYS = ["B0_30", "B31_60", "B61_90", "BOver90"] as const;
const TOTAL_KEYS = ["TotalArrears", "Current", "Former", "PastDue30", "Prepays", "PerUnit", "Units", ...BUCKET_KEYS] as const;
const TENANT_KEYS = [...BUCKET_KEYS, "TotalArrears", "PastDue30"] as const;
const PROP_KEYS = ["TotalArrears", "Current", "Former", "PastDue30", "Prepays", "PerUnit"] as const;
type TenantRow = { name: string; values: Record<(typeof TENANT_KEYS)[number], number | null> };

const perUnit = (v: number | null | undefined) => formatAmount(v);

const TENANT_COLUMNS: Column<TenantRow>[] = [
    { key: "name", label: "Tenants", render: (r) => r.name },
    ...AGE_BUCKETS.map((b, i) => ({ key: b, label: `${b} days`, numeric: true, render: (r: TenantRow) => formatAmount(r.values[BUCKET_KEYS[i]]) })),
    { key: "total", label: "Total arrears", numeric: true, render: (r) => formatAmount(r.values.TotalArrears) },
    { key: "pd", label: "Past due > 30 days", numeric: true, render: (r) => formatAmount(r.values.PastDue30) },
];

const PROP_COLUMNS: Column<Named<(typeof PROP_KEYS)[number]>>[] = [
    { key: "name", label: "Property", render: (r) => r.name },
    { key: "total", label: "Total arrears", numeric: true, render: (r) => formatAmount(r.values.TotalArrears) },
    { key: "cur", label: "Current tenants", numeric: true, render: (r) => formatAmount(r.values.Current) },
    { key: "for", label: "Former tenants", numeric: true, render: (r) => formatAmount(r.values.Former) },
    { key: "pd", label: "Past due > 30 days", numeric: true, render: (r) => formatAmount(r.values.PastDue30) },
    { key: "pre", label: "Prepays", numeric: true, render: (r) => formatAmount(r.values.Prepays) },
    { key: "pu", label: "Arrears per unit", numeric: true, render: (r) => perUnit(r.values.PerUnit) },
];

/** R-7 Arrears (BR-19): balances at the selected month end; the period tabs do not apply. */
export function Arrears() {
    const theme = useCssTheme();
    const { filters } = useFilters();
    const on = filters.month !== null;
    const totalsQ = useKwQuery(on ? r7TotalsQuery(filters) : null);
    const tenantQ = useKwQuery(on ? r7ByTenantQuery(filters) : null);
    const propQ = useKwQuery(on ? r7ByPropertyQuery(filters) : null);
    const t = useMemo(() => readRow(totalsQ.table, TOTAL_KEYS), [totalsQ.table]);
    const tenants = useMemo<TenantRow[]>(() => {
        const tb = tenantQ.table;
        if (!tb) return [];
        const c = columnIndex(tb, "IsCurrentTenant");
        const rows = tb.rows.map((row) => ({
            current: row[c] === true,
            name: row[c] === true ? "Current tenants" : "Former tenants",
            values: readNumbers(tb, row, TENANT_KEYS),
        }));
        return rows.sort((a, b) => Number(b.current) - Number(a.current));
    }, [tenantQ.table]);
    const props = useMemo(
        () => sortBy(readByName(propQ.table, "PropertyCode", "PropertyName", PROP_KEYS), (r) => r.values.TotalArrears, "desc"),
        [propQ.table],
    );
    const footer: TenantRow | undefined = t
        ? {
              name: "All tenants",
              values: { B0_30: t.B0_30, B31_60: t.B31_60, B61_90: t.B61_90, BOver90: t.BOver90, TotalArrears: t.TotalArrears, PastDue30: t.PastDue30 },
          }
        : undefined;
    const chartData = useMemo(
        () => bucketBarTable(tenants.map((r) => ({ tenants: r.name, buckets: BUCKET_KEYS.map((k) => r.values[k]) }))),
        [tenants],
    );
    const at = filters.month ? `at ${formatMonth(filters.month)} month end` : "";
    const error = totalsQ.error ?? tenantQ.error ?? propQ.error;

    return (
        <div className="flex flex-col gap-4 p-6">
            <PageHeader
                title="Arrears"
                period={false}
                help="Unpaid balances at the selected month end (BR-19), never summed over months; the period tabs do not apply. Prepays (credit balances) are shown separately and are not netted against arrears."
            />
            {error && <ErrorCard message={error} />}
            <KpiRow loading={!t} count={6}>
                <Kpi title="Total arrears" subtitle={at} value={formatMoneyShort(t?.TotalArrears)} />
                <Kpi title="Current tenants" subtitle={at} value={formatMoneyShort(t?.Current)} />
                <Kpi title="Former tenants" subtitle={at} value={formatMoneyShort(t?.Former)} />
                <Kpi title="Past due > 30 days" subtitle={at} value={formatMoneyShort(t?.PastDue30)} />
                <Kpi title="Prepays" subtitle={at} value={formatMoneyShort(t?.Prepays)} subtext="Credit balances, shown as the model stores them (negative)" />
                <Kpi
                    title="Arrears per unit"
                    subtitle={at}
                    value={perUnit(t?.PerUnit)}
                    subtext={t?.Units ? `Total arrears ÷ ${t.Units.toLocaleString("en-US")} residential units` : undefined}
                />
            </KpiRow>
            {/* Side by side only from 1536 px: the 7-column bucket table needs the full width below that. */}
            <div className="grid grid-cols-1 items-start gap-4 2xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
                {tenantQ.isLoading || !on ? (
                    <Skeleton className="h-80 rounded-xl bg-white" />
                ) : (
                    <VegaVisual
                        header={{ title: "Arrears by age", subtitle: "Days past due, current and former tenants." }}
                        spec={BUCKET_BAR_SPEC}
                        data={chartData}
                        theme={theme}
                        style={{ height: 320 }}
                    />
                )}
                <SimpleTable
                    title="Age buckets"
                    subtitle="Current and former tenants separately."
                    columns={TENANT_COLUMNS}
                    rows={tenants}
                    rowKey={(r) => r.name}
                    footer={footer}
                />
            </div>
            <SimpleTable title="By property" subtitle="Highest total arrears first." columns={PROP_COLUMNS} rows={props} rowKey={(r) => r.code} />
        </div>
    );
}
