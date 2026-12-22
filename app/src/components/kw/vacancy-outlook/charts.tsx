import { useMemo } from "react";
import { ChartCard } from "@/components/kw/chart";
import { ErrorCard } from "@/components/kw/error-card";
import { MessageCard } from "@/components/kw/message-card";
import type { VacancyOutlookData } from "@/components/kw/vacancy-outlook/data";
import { clickedCode } from "@/lib/kw/comparison";
import { expiringSpec, expiringTable, riskBarSpec, riskBarTable } from "@/lib/kw/vacancy";

/** All bars visible, and no shared hover layer: it covers the bars, so clicks and the own tooltip are lost. */
const RISK_BARS = { disableCategoricalScroll: true, disableLineChartCrosshairTooltip: true };

export function PropertyRiskChart({ rows, isLoading, error, onPick }: VacancyOutlookData["properties"] & { onPick: (code: string) => void }) {
    const spec = useMemo(() => riskBarSpec(rows.map((r) => r.name), "Property", true), [rows]);
    const data = useMemo(() => riskBarTable(rows), [rows]);
    if (error) return <ErrorCard what="Properties" message={error} />;
    if (!isLoading && rows.length === 0) return <MessageCard>No residential units for this selection.</MessageCard>;
    return (
        <ChartCard
            title="Sorted by vacancy risk, coloured by on notice %"
            help="Properties, highest vacancy risk first. On notice %: red above 7%, amber above 5.5%. Click a bar to list that property's leases below."
            loading={isLoading}
            spec={spec}
            data={data}
            selectableFields={["code"]}
            onInteraction={(events) => {
                const code = clickedCode(events);
                if (code) onPick(code);
            }}
            capabilities={RISK_BARS}
            minHeight={Math.max(220, 18 * rows.length + 120)}
        />
    );
}

export function UnitTypeRiskChart({ rows, isLoading, error }: VacancyOutlookData["unitTypes"]) {
    const spec = useMemo(() => riskBarSpec(rows.map((r) => r.name), "Unit type", false), [rows]);
    const data = useMemo(() => riskBarTable(rows), [rows]);
    if (error) return <ErrorCard what="Unit types" message={error} />;
    return <ChartCard title="Vacancy risk % by unit type" help="Highest first." loading={isLoading} spec={spec} data={data} capabilities={RISK_BARS} minHeight={320} />;
}

export function ExpiringLeasesChart({ rows, isLoading, error }: VacancyOutlookData["expiring"]) {
    const spec = useMemo(() => expiringSpec(rows.map((r) => r.month)), [rows]);
    const data = useMemo(() => expiringTable(rows), [rows]);
    if (error) return <ErrorCard what="Expiring leases" message={error} />;
    return (
        <ChartCard title="Expiring leases by month" help="Renewed, not renewed, or not known yet in the loaded data." loading={isLoading} spec={spec} data={data} minHeight={320} />
    );
}
