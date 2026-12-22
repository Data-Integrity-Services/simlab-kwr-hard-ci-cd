import { ErrorCard } from "@/components/kw/error-card";
import { Kpi, KpiRow } from "@/components/kw/kpi";
import type { VacancyOutlookData } from "@/components/kw/vacancy-outlook/data";
import { FORMAT } from "@/lib/kw/constants";
import { formatMoneyShort, formatPercent } from "@/lib/kw/format";
import { noticeBand } from "@/lib/kw/vacancy";
import { cn } from "@/lib/utils";

const count = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v.toLocaleString("en-US"));

export function VacancyKpiCards({ value: t, error, range }: VacancyOutlookData["totals"] & { range: string }) {
    if (error) return <ErrorCard what="Key figures" message={error} />;
    return (
        <KpiRow loading={!t} count={4}>
            <Kpi title="Vacancy risk %" subtitle={range} value={t?.vacancyRisk ?? null} format={FORMAT.percent} subtext={`${count(t?.atRisk)} of ${count(t?.units)} residential units`} />
            <Kpi title="Units at risk" subtitle={range} value={t?.atRisk ?? null} format={FORMAT.count} subtext={`${count(t?.notice)} on notice, ${count(t?.expiringOnly)} lease ending only`} />
            <Kpi title="Rent at risk" subtitle="per month" value={formatMoneyShort(t?.rent)} subtext="Rent plus concession" />
            <Kpi
                title="Renewal secured %"
                subtitle={range}
                value={t?.renewalSecured ?? t?.renewalNote ?? null}
                format={FORMAT.percent}
                subtext={t?.renewalSecured !== null && t?.renewalNote ? `Renewals ${t.renewalNote}` : `${count(t?.expiring)} leases ending`}
            />
        </KpiRow>
    );
}

/** On notice % with its colour band, the month-to-month count and how complete the renewals are. */
export function NoticeLine({ value: t }: VacancyOutlookData["totals"]) {
    if (!t) return null;
    const band = noticeBand(t.onNotice);
    return (
        <p className="text-sm text-dis-muted-text">
            <span className={cn("font-semibold", band === "red" ? "text-unfavourable" : band === "amber" ? "text-env-dev" : "text-dis-navy")}>
                On notice: {formatPercent(t.onNotice)} of units
            </span>{" "}
            (red above 7%, amber above 5.5%; the colours on this page use this figure only). Month-to-month leases: {count(t.monthToMonth)}, not in units at risk.
            {t.renewalNote === "not known yet" || t.renewalNote?.startsWith("known to")
                ? ` Renewals are ${t.renewalNote}; later leases count as at risk, so Vacancy risk % is likely too high.`
                : " For past months, renewals include what was recorded later."}
        </p>
    );
}
