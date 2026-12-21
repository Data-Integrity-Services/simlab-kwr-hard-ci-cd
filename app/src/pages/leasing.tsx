import { useMemo } from "react";
import { VegaVisual, useCssTheme } from "@microsoft/fabric-visuals";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorCard } from "@/components/kw/error-card";
import { Kpi, KpiRow } from "@/components/kw/kpi";
import { PageHeader } from "@/components/kw/page-header";
import { SimpleTable, type Column } from "@/components/kw/simple-table";
import { useKwQuery } from "@/hooks/use-kw-query";
import { multiLineSpec, multiLineTable } from "@/lib/kw/charts";
import { r6ByPropertyQuery, r6TotalsQuery, r6TrendQuery } from "@/lib/kw/dax";
import { useFilters } from "@/lib/kw/filters";
import { formatMonth, formatPercent } from "@/lib/kw/format";
import { readByName, readMonths, readRow, type Named } from "@/lib/kw/operations";

const KEYS = ["New", "Renewals", "TradeOutNew", "TradeOutRenewal", "TradeOutBlended", "InBand", "BandExceptions"] as const;
type K = (typeof KEYS)[number];
const SERIES = [
    { label: "Trade-out % (new)", colour: "#2a6fdb" },
    { label: "Trade-out % (renewal)", colour: "#9fb3d1" },
    { label: "Trade-out % (blended)", colour: "#22406e" },
];
const SPEC = multiLineSpec(SERIES, "Trade-out %", ".1%");
const count = (v: number | null) => (v ?? 0).toLocaleString("en-US");

const COLUMNS: Column<Named<K>>[] = [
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

/** R-6 Leasing and trade-out (BR-18): counts for all properties; trade-out from in-band leases only. */
export function Leasing() {
    const theme = useCssTheme();
    const { filters } = useFilters();
    const on = filters.month !== null;
    const totalsQ = useKwQuery(on ? r6TotalsQuery(filters) : null);
    const propQ = useKwQuery(on ? r6ByPropertyQuery(filters) : null);
    const trendQ = useKwQuery(on ? r6TrendQuery(filters) : null);
    const t = useMemo(() => readRow(totalsQ.table, KEYS), [totalsQ.table]);
    const props = useMemo(() => readByName(propQ.table, "PropertyCode", "PropertyName", KEYS).sort((a, b) => a.name.localeCompare(b.name)), [propQ.table]);
    const trend = useMemo(() => readMonths(trendQ.table, ["TradeOutNew", "TradeOutRenewal", "TradeOutBlended"] as const), [trendQ.table]);
    const trendData = useMemo(
        () =>
            multiLineTable(
                trend.map((m) => ({
                    month: m.month,
                    preliminary: m.preliminary,
                    values: { "Trade-out % (new)": m.values.TradeOutNew, "Trade-out % (renewal)": m.values.TradeOutRenewal, "Trade-out % (blended)": m.values.TradeOutBlended },
                })),
                SERIES.map((s) => s.label),
            ),
        [trend],
    );
    const sub = filters.month ? `${filters.period} to ${formatMonth(filters.month)}` : "";
    const error = totalsQ.error ?? propQ.error ?? trendQ.error;

    return (
        <div className="flex flex-col gap-4 p-6">
            <PageHeader
                title="Leasing and trade-out"
                help="Trade-out % = average new effective rent ÷ average previous effective rent − 1, using in-band leases only (BR-18). Leases outside the band are band exceptions and are left out of trade-out %."
            />
            {error && <ErrorCard message={error} />}
            <KpiRow loading={!t} count={6}>
                <Kpi title="New leases" subtitle={sub} value={t?.New ?? null} format="#,0" />
                <Kpi title="Renewals" subtitle={sub} value={t?.Renewals ?? null} format="#,0" />
                <Kpi title="Trade-out % (new)" subtitle={sub} value={t?.TradeOutNew ?? null} format="0.0%" />
                <Kpi title="Trade-out % (renewal)" subtitle={sub} value={t?.TradeOutRenewal ?? null} format="0.0%" />
                <Kpi title="Trade-out % (blended)" subtitle={sub} value={t?.TradeOutBlended ?? null} format="0.0%" />
                <Kpi
                    title="Band exceptions"
                    subtitle={sub}
                    value={t?.BandExceptions ?? null}
                    format="#,0"
                    subtext={t ? `Outside the BR-18 band; ${count(t.InBand)} leases in band` : undefined}
                />
            </KpiRow>
            {trendQ.isLoading || !on ? (
                <Skeleton className="h-80 rounded-xl bg-white" />
            ) : (
                <VegaVisual
                    header={{ title: "Trade-out %, last 13 months", subtitle: "Each month on its own: new, renewal and blended. Dashed lines are preliminary months." }}
                    spec={SPEC}
                    data={trendData}
                    theme={theme}
                    style={{ height: 300 }}
                />
            )}
            <SimpleTable title="By property" subtitle="Band exceptions are highlighted." columns={COLUMNS} rows={props} rowKey={(r) => r.code} />
        </div>
    );
}
