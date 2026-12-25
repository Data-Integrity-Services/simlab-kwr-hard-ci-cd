import { useMemo } from "react";
import { ErrorCard } from "@/components/kw/error-card";
import { MessageCard } from "@/components/kw/message-card";
import { RankBars } from "@/components/kw/rank-bars";
import { StackedBars } from "@/components/kw/stacked-bars";
import { riskColumns } from "@/components/kw/vacancy-outlook/columns";
import type { VacancyOutlookData } from "@/components/kw/vacancy-outlook/data";
import { RENEWAL_CHART, expiringRows } from "@/lib/kw/chart-data";
import { countTick, percentTick } from "@/lib/kw/chart-style";
import { BANDS, BAND_COLOUR, BAND_LABEL } from "@/lib/kw/constants";
import { formatAmount, formatCount, formatPercent } from "@/lib/kw/format";
import { noticeBand, type RiskRow } from "@/lib/kw/vacancy";

/** Bars of Vacancy risk %; the colour is the On notice % band only. */
const RISK_LOOK = {
    value: (r: RiskRow) => r.vacancyRisk,
    label: (r: RiskRow) => formatPercent(r.vacancyRisk),
    colour: (r: RiskRow) => BAND_COLOUR[noticeBand(r.onNotice)],
    tick: percentTick,
    legend: BANDS.map((b) => ({ label: `On notice ${BAND_LABEL[b]}`, colour: BAND_COLOUR[b] })),
};
const tip = (r: RiskRow) => ({
    title: r.name,
    rows: [
        { label: "Vacancy risk %", value: formatPercent(r.vacancyRisk) },
        { label: "On notice %", value: formatPercent(r.onNotice) },
        { label: "Units at risk", value: formatCount(r.atRisk) },
        { label: "of which on notice", value: formatCount(r.notice) },
        { label: "Residential units", value: formatCount(r.units) },
        { label: "Rent at risk per month", value: formatAmount(r.rent) },
    ],
});

export function PropertyRiskChart({ rows, isLoading, error, onPick }: VacancyOutlookData["properties"] & { onPick: (code: string) => void }) {
    if (error) return <ErrorCard what="Properties" message={error} />;
    if (!isLoading && rows.length === 0) return <MessageCard>No residential units for this selection.</MessageCard>;
    return (
        <RankBars
            title="Sorted by vacancy risk, coloured by on notice %"
            help="Properties, highest vacancy risk first. On notice %: yellow above 7%, navy above 5.5%, grey below. Click a bar to list that property's leases below."
            rows={rows}
            loading={isLoading}
            tip={(r) => ({ ...tip(r), footer: "Click to list the leases below" })}
            onPick={(r) => onPick(r.code)}
            columns={riskColumns("Property")}
            {...RISK_LOOK}
        />
    );
}

export function UnitTypeRiskChart({ rows, isLoading, error }: VacancyOutlookData["unitTypes"]) {
    if (error) return <ErrorCard what="Unit types" message={error} />;
    if (!isLoading && rows.length === 0) return <MessageCard>No unit types for this selection.</MessageCard>;
    return <RankBars title="Vacancy risk % by unit type" help="Highest first, coloured by on notice %." rows={rows} loading={isLoading} tip={tip} columns={riskColumns("Unit type")} minHeight={320} {...RISK_LOOK} />;
}

export function ExpiringLeasesChart({ rows, isLoading, error }: VacancyOutlookData["expiring"]) {
    const data = useMemo(() => expiringRows(rows), [rows]);
    if (error) return <ErrorCard what="Expiring leases" message={error} />;
    return (
        <StackedBars
            layout="columns"
            title="Expiring leases by month"
            help="By lease end month: renewed, not renewed, or not known yet in the loaded data."
            rows={data}
            series={RENEWAL_CHART}
            format={formatCount}
            kind="count"
            tick={countTick}
            labels
            loading={isLoading}
            minHeight={320}
        />
    );
}
