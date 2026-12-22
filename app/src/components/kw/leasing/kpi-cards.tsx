import { Kpi, KpiRow } from "@/components/kw/kpi";
import { FORMAT, TRADE_OUT_LABEL, type LeasingKey } from "@/lib/kw/constants";
import { useFilters } from "@/lib/kw/filters";
import { formatMonth } from "@/lib/kw/format";

export function LeasingKpiCards({ totals: t }: { totals: Record<LeasingKey, number | null> | undefined }) {
    const { filters } = useFilters();
    const sub = filters.month ? `${filters.period} to ${formatMonth(filters.month)}` : "";
    return (
        <KpiRow loading={!t} count={6}>
            <Kpi title="New leases" subtitle={sub} value={t?.New ?? null} format={FORMAT.count} />
            <Kpi title="Renewals" subtitle={sub} value={t?.Renewals ?? null} format={FORMAT.count} />
            <Kpi title={TRADE_OUT_LABEL.TradeOutNew} subtitle={sub} value={t?.TradeOutNew ?? null} format={FORMAT.percent} />
            <Kpi title={TRADE_OUT_LABEL.TradeOutRenewal} subtitle={sub} value={t?.TradeOutRenewal ?? null} format={FORMAT.percent} />
            <Kpi title={TRADE_OUT_LABEL.TradeOutBlended} subtitle={sub} value={t?.TradeOutBlended ?? null} format={FORMAT.percent} />
            <Kpi
                title="Band exceptions"
                subtitle={sub}
                value={t?.BandExceptions ?? null}
                format={FORMAT.count}
                subtext={t ? `Outside the BR-18 band; ${(t.InBand ?? 0).toLocaleString("en-US")} leases in band` : undefined}
            />
        </KpiRow>
    );
}
