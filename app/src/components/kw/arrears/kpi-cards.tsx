import type { ArrearsTotals } from "@/components/kw/arrears/data";
import { Kpi, KpiRow } from "@/components/kw/kpi";
import { TENANT_LABEL } from "@/lib/kw/constants";
import { formatAmount, formatCount, formatMoneyShort } from "@/lib/kw/format";

/** Balances, so each card says "at month end" (the period tabs do not apply). */
const AT = "at month end";

export function ArrearsKpiCards({ totals: t }: { totals: ArrearsTotals }) {
    return (
        <KpiRow loading={!t} count={6}>
            <Kpi title="Total arrears" period={AT} value={formatMoneyShort(t?.TotalArrears)} />
            <Kpi title={TENANT_LABEL.current} period={AT} value={formatMoneyShort(t?.Current)} />
            <Kpi title={TENANT_LABEL.former} period={AT} value={formatMoneyShort(t?.Former)} />
            <Kpi title="Past due > 30 days" period={AT} value={formatMoneyShort(t?.PastDue30)} />
            <Kpi title="Prepays" period={AT} value={formatMoneyShort(t?.Prepays)} note="Tenants who paid ahead" help="Credit balances, shown as the model stores them (negative). They are not netted against arrears." />
            <Kpi title="Arrears per unit" period={AT} value={formatAmount(t?.PerUnit)} note={t?.Units ? `Total arrears ÷ ${formatCount(t.Units)} residential units` : undefined} />
        </KpiRow>
    );
}
