import type { ArrearsTotals } from "@/components/kw/arrears/data";
import { Kpi, KpiRow } from "@/components/kw/kpi";
import { TENANT_LABEL } from "@/lib/kw/constants";
import { useFilters } from "@/lib/kw/filters";
import { formatAmount, formatMoneyShort, formatMonth } from "@/lib/kw/format";

export function ArrearsKpiCards({ totals: t }: { totals: ArrearsTotals }) {
    const { filters } = useFilters();
    const at = filters.month ? `at ${formatMonth(filters.month)} month end` : "";
    return (
        <KpiRow loading={!t} count={6} narrow>
            <Kpi title="Total arrears" subtitle={at} value={formatMoneyShort(t?.TotalArrears)} />
            <Kpi title={TENANT_LABEL.current} subtitle={at} value={formatMoneyShort(t?.Current)} />
            <Kpi title={TENANT_LABEL.former} subtitle={at} value={formatMoneyShort(t?.Former)} />
            <Kpi title="Past due > 30 days" subtitle={at} value={formatMoneyShort(t?.PastDue30)} />
            <Kpi title="Prepays" subtitle={at} value={formatMoneyShort(t?.Prepays)} subtext="Credit balances, shown as the model stores them (negative)" />
            <Kpi
                title="Arrears per unit"
                subtitle={at}
                value={formatAmount(t?.PerUnit)}
                subtext={t?.Units ? `Total arrears ÷ ${t.Units.toLocaleString("en-US")} residential units` : undefined}
            />
        </KpiRow>
    );
}
