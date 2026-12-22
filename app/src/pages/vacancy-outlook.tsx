import { useMemo, useState } from "react";
import { VegaVisual, useCssTheme } from "@microsoft/fabric-visuals";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorCard } from "@/components/kw/error-card";
import { Kpi, KpiRow } from "@/components/kw/kpi";
import { PageHeader } from "@/components/kw/page-header";
import { SimpleTable, type Column } from "@/components/kw/simple-table";
import { useKwQuery } from "@/hooks/use-kw-query";
import { clickedCode } from "@/lib/kw/comparison";
import { voByMonthQuery, voByPropertyQuery, voByUnitTypeQuery, voLeasesQuery, voTotalsQuery, voUnitsQuery } from "@/lib/kw/dax";
import { useFilters } from "@/lib/kw/filters";
import { formatAmount, formatMoneyShort, formatMonth, formatPercent } from "@/lib/kw/format";
import {
    expiringSpec,
    expiringTable,
    monthsAfter,
    noticeBand,
    readExpiring,
    readLeases,
    readRisk,
    readTotals,
    riskBarSpec,
    riskBarTable,
    type LeaseRow,
} from "@/lib/kw/vacancy";
import { cn } from "@/lib/utils";

const count = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v.toLocaleString("en-US"));

const LEASE_COLUMNS: Column<LeaseRow>[] = [
    { key: "unit", label: "Unit", render: (r) => r.unit },
    { key: "type", label: "Unit type", render: (r) => r.unitType },
    { key: "start", label: "Lease start", render: (r) => r.leaseStart ?? "—" },
    { key: "end", label: "Lease end", render: (r) => r.leaseEnd ?? "not in these 3 months" },
    { key: "renewal", label: "Renewal", render: (r) => r.renewal ?? "—" },
    { key: "notice", label: "On notice, not re-let", render: (r) => (r.onNotice ? "Yes" : "No"), className: (r) => (r.onNotice ? "font-semibold" : undefined) },
    { key: "risk", label: "At risk", render: (r) => (r.atRisk ? "Yes" : "No") },
    { key: "rent", label: "Rent at risk per month", numeric: true, render: (r) => formatAmount(r.rent) },
];

/** All bars visible, and no shared hover layer: it covers the bars, so clicks and the own tooltip are lost. */
const RISK_BARS = { disableCategoricalScroll: true, disableLineChartCrosshairTooltip: true };

/** IMP-33 Vacancy outlook: which properties may lose occupancy in the 3 calendar months after the month chosen. */
export function VacancyOutlook() {
    const theme = useCssTheme();
    const { filters } = useFilters();
    const [picked, setPicked] = useState<string | null>(null);
    const on = filters.month !== null;
    const totalsQ = useKwQuery(on ? voTotalsQuery(filters) : null);
    const propQ = useKwQuery(on ? voByPropertyQuery(filters) : null);
    const monthQ = useKwQuery(on ? voByMonthQuery(filters) : null);
    const typeQ = useKwQuery(on ? voByUnitTypeQuery(filters) : null);

    const t = useMemo(() => readTotals(totalsQ.table), [totalsQ.table]);
    const props = useMemo(() => readRisk(propQ.table, "PropertyCode", "PropertyName"), [propQ.table]);
    const types = useMemo(() => readRisk(typeQ.table, "UnitTypeDescription", "UnitTypeDescription"), [typeQ.table]);
    const expiring = useMemo(() => readExpiring(monthQ.table, filters.month), [monthQ.table, filters.month]);

    // The Property filter wins; otherwise the bar clicked, as long as it is still in the list.
    const selected = filters.property ?? (props.some((p) => p.code === picked) ? picked : null);
    const selectedName = props.find((p) => p.code === selected)?.name ?? selected ?? "";
    const unitsQ = useKwQuery(on && selected ? voUnitsQuery(filters, selected) : null);
    const leasesQ = useKwQuery(on && selected ? voLeasesQuery(filters, selected) : null);
    const leases = useMemo(() => readLeases(unitsQ.table, leasesQ.table), [unitsQ.table, leasesQ.table]);

    const propSpec = useMemo(() => riskBarSpec(props.map((r) => r.name), "Property", true), [props]);
    const propData = useMemo(() => riskBarTable(props), [props]);
    const typeSpec = useMemo(() => riskBarSpec(types.map((r) => r.name), "Unit type", false), [types]);
    const typeData = useMemo(() => riskBarTable(types), [types]);
    const monthSpec = useMemo(() => expiringSpec(expiring.map((r) => r.month)), [expiring]);
    const monthData = useMemo(() => expiringTable(expiring), [expiring]);

    const ahead = filters.month ? monthsAfter(filters.month) : [];
    const range = ahead.length ? `${formatMonth(ahead[0])} to ${formatMonth(ahead[2])}` : "";
    const band = noticeBand(t?.onNotice);
    const leaseError = unitsQ.error ?? leasesQ.error;

    return (
        <div className="flex flex-col gap-4 p-6">
            <PageHeader
                title="Vacancy outlook"
                period={false}
                help={`Residential units that may go vacant in the next 3 calendar months${range ? ` (${range})` : ""}. At risk = on notice and not re-let, or lease ending with no renewal recorded.`}
            />
            {totalsQ.error && <ErrorCard what="Key figures" message={totalsQ.error} />}
            {!totalsQ.error && (
                <KpiRow loading={!t} count={4}>
                    <Kpi title="Vacancy risk %" subtitle={range} value={t?.vacancyRisk ?? null} format="0.0%" subtext={`${count(t?.atRisk)} of ${count(t?.units)} residential units`} />
                    <Kpi title="Units at risk" subtitle={range} value={t?.atRisk ?? null} format="#,0" subtext={`${count(t?.notice)} on notice, ${count(t?.expiringOnly)} lease ending only`} />
                    <Kpi title="Rent at risk" subtitle="per month" value={formatMoneyShort(t?.rent)} subtext="Rent plus concession" />
                    <Kpi
                        title="Renewal secured %"
                        subtitle={range}
                        value={t?.renewalSecured ?? t?.renewalNote ?? null}
                        format="0.0%"
                        subtext={t?.renewalSecured !== null && t?.renewalNote ? `Renewals ${t.renewalNote}` : `${count(t?.expiring)} leases ending`}
                    />
                </KpiRow>
            )}
            {t && (
                <p className="text-sm text-dis-muted-text">
                    <span className={cn("font-semibold", band === "red" ? "text-unfavourable" : band === "amber" ? "text-env-dev" : "text-dis-navy")}>
                        On notice: {formatPercent(t.onNotice)} of units
                    </span>{" "}
                    (red above 7%, amber above 5.5%; the colours on this page use this figure only). Month-to-month leases: {count(t.monthToMonth)}, not in units at risk.
                    {t.renewalNote === "not known yet" || t.renewalNote?.startsWith("known to")
                        ? ` Renewals are ${t.renewalNote}; later leases count as at risk, so Vacancy risk % is likely too high.`
                        : " For past months, renewals include what was recorded later."}
                </p>
            )}

            {propQ.error ? (
                <ErrorCard what="Properties" message={propQ.error} />
            ) : propQ.isLoading || !on ? (
                <Skeleton className="h-[480px] rounded-xl bg-white" />
            ) : props.length === 0 ? (
                <Card>
                    <CardContent className="text-sm text-dis-muted-text">No residential units for this selection.</CardContent>
                </Card>
            ) : (
                <VegaVisual
                    header={{ title: "Properties by vacancy risk %", subtitle: "Highest first. Click a bar to list that property's leases below." }}
                    spec={propSpec}
                    data={propData}
                    theme={theme}
                    selectableFields={["code"]}
                    onInteraction={(events) => {
                        const code = clickedCode(events);
                        if (code) setPicked(code);
                    }}
                    capabilities={RISK_BARS}
                    style={{ height: Math.max(220, 18 * props.length + 120) }}
                />
            )}

            {leaseError ? (
                <ErrorCard what="Leases" message={leaseError} />
            ) : selected === null ? (
                <Card>
                    <CardContent className="text-sm text-dis-muted-text">Click a property in the chart, or choose one in the Property filter, to see its leases.</CardContent>
                </Card>
            ) : unitsQ.isLoading || leasesQ.isLoading ? (
                <Skeleton className="h-60 rounded-xl bg-white" />
            ) : (
                <SimpleTable
                    title={`Leases: ${selectedName}`}
                    subtitle={`Leases ending ${range}, plus units on notice. ${leases.length.toLocaleString("en-US")} rows, units at risk first.`}
                    columns={LEASE_COLUMNS}
                    rows={leases}
                    rowKey={(r) => r.key}
                />
            )}

            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
                {monthQ.error ? (
                    <ErrorCard what="Expiring leases" message={monthQ.error} />
                ) : monthQ.isLoading || !on ? (
                    <Skeleton className="h-80 rounded-xl bg-white" />
                ) : (
                    <VegaVisual
                        header={{ title: "Expiring leases by month", subtitle: "Renewed, not renewed, or not known yet in the loaded data." }}
                        spec={monthSpec}
                        data={monthData}
                        theme={theme}
                        style={{ height: 320 }}
                    />
                )}
                {typeQ.error ? (
                    <ErrorCard what="Unit types" message={typeQ.error} />
                ) : typeQ.isLoading || !on ? (
                    <Skeleton className="h-80 rounded-xl bg-white" />
                ) : (
                    <VegaVisual
                        header={{ title: "Vacancy risk % by unit type", subtitle: "Highest first." }}
                        spec={typeSpec}
                        data={typeData}
                        theme={theme}
                        capabilities={RISK_BARS}
                        style={{ height: 320 }}
                    />
                )}
            </div>
        </div>
    );
}
