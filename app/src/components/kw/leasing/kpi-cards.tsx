import { Kpi, KpiRow } from "@/components/kw/kpi";
import { FORMAT, TRADE_OUT_LABEL, type LeasingKey } from "@/lib/kw/constants";

export function LeasingKpiCards({ totals: t }: { totals: Record<LeasingKey, number | null> | undefined }) {
    return (
        <KpiRow loading={!t} count={6}>
            <Kpi title="New leases" value={t?.New ?? null} format={FORMAT.count} />
            <Kpi title="Renewals" value={t?.Renewals ?? null} format={FORMAT.count} />
            <Kpi title={TRADE_OUT_LABEL.TradeOutNew} value={t?.TradeOutNew ?? null} format={FORMAT.percent} />
            <Kpi title={TRADE_OUT_LABEL.TradeOutRenewal} value={t?.TradeOutRenewal ?? null} format={FORMAT.percent} />
            <Kpi title={TRADE_OUT_LABEL.TradeOutBlended} value={t?.TradeOutBlended ?? null} format={FORMAT.percent} />
            <Kpi
                title="Band exceptions"
               
                value={t?.BandExceptions ?? null}
                format={FORMAT.count}
                subtext={t ? `Outside the BR-18 band; ${(t.InBand ?? 0).toLocaleString("en-US")} leases in band` : undefined}
            />
        </KpiRow>
    );
}
