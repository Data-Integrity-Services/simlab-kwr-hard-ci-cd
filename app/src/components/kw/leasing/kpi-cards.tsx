import { Kpi, KpiRow } from "@/components/kw/kpi";
import type { LeasingKey } from "@/lib/kw/constants";
import { formatCount, formatPercent } from "@/lib/kw/format";

export function LeasingKpiCards({ totals: t }: { totals: Record<LeasingKey, number | null> | undefined }) {
    return (
        <KpiRow loading={!t} count={6}>
            <Kpi title="New leases" value={formatCount(t?.New)} />
            <Kpi title="Renewals" value={formatCount(t?.Renewals)} />
            <Kpi title="Trade-out % new" value={formatPercent(t?.TradeOutNew)} />
            <Kpi title="Trade-out % renewal" value={formatPercent(t?.TradeOutRenewal)} />
            <Kpi title="Trade-out % blended" value={formatPercent(t?.TradeOutBlended)} />
            <Kpi title="Band exceptions" value={formatCount(t?.BandExceptions)} note={`Outside the BR-18 band; ${formatCount(t?.InBand ?? 0)} leases in band`} />
        </KpiRow>
    );
}
