import { ErrorCard } from "@/components/kw/error-card";
import { Kpi, KpiRow } from "@/components/kw/kpi";
import type { VacancyOutlookData } from "@/components/kw/vacancy-outlook/data";
import { formatCount, formatMoneyShort, formatPercent } from "@/lib/kw/format";
import { noticeText } from "@/lib/kw/vacancy";

export function VacancyKpiCards({ value: t, error, range }: VacancyOutlookData["totals"] & { range: string }) {
    if (error) return <ErrorCard what="Key figures" message={error} />;
    return (
        <KpiRow loading={!t} count={4}>
            <Kpi
                title="Vacancy risk %"
                period={range}
                value={formatPercent(t?.vacancyRisk)}
                gauge={{ value: t?.vacancyRisk }}
                help={t && noticeText(t)}
                note={`${formatCount(t?.atRisk)} of ${formatCount(t?.units)} residential units`}
            />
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
