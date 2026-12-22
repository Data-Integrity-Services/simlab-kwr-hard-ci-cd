import { ErrorCard } from "@/components/kw/error-card";
import { Kpi, KpiRow } from "@/components/kw/kpi";
import type { VacancyOutlookData } from "@/components/kw/vacancy-outlook/data";
import { formatCount, formatMoneyShort, formatPercent } from "@/lib/kw/format";
import { noticeBand } from "@/lib/kw/vacancy";
import { cn } from "@/lib/utils";

export function VacancyKpiCards({ value: t, error, range }: VacancyOutlookData["totals"] & { range: string }) {
    if (error) return <ErrorCard what="Key figures" message={error} />;
    return (
        <KpiRow loading={!t} count={4}>
            <Kpi title="Vacancy risk %" period={range} value={formatPercent(t?.vacancyRisk)} note={`${formatCount(t?.atRisk)} of ${formatCount(t?.units)} residential units`} />
            <Kpi title="Units at risk" period={range} value={formatCount(t?.atRisk)} note={`${formatCount(t?.notice)} on notice, ${formatCount(t?.expiringOnly)} lease ending only`} />
            <Kpi title="Rent at risk per month" period={range} value={formatMoneyShort(t?.rent)} note="Rent plus concession" />
            <Kpi
                title="Renewal secured %"
                period={range}
                value={t?.renewalSecured === null || t?.renewalSecured === undefined ? (t?.renewalNote ?? "—") : formatPercent(t.renewalSecured)}
                note={t?.renewalSecured !== null && t?.renewalNote ? `Renewals ${t.renewalNote}` : `${formatCount(t?.expiring)} leases ending`}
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
            (red above 7%, amber above 5.5%; the colours on this page use this figure only). Month-to-month leases: {formatCount(t.monthToMonth)}, not in units at risk.
            {t.renewalNote === "not known yet" || t.renewalNote?.startsWith("known to")
                ? ` Renewals are ${t.renewalNote}; later leases count as at risk, so Vacancy risk % is likely too high.`
                : " For past months, renewals include what was recorded later."}
        </p>
    );
}
