import { StackedBars } from "@/components/kw/stacked-bars";
import { TENANT_CHART } from "@/lib/kw/chart-data";
import { moneyTick } from "@/lib/kw/chart-style";
import type { ArrearsPropertyKey } from "@/lib/kw/constants";
import { formatAmount } from "@/lib/kw/format";
import type { ExportColumn } from "@/lib/kw/export";
import type { Named } from "@/lib/kw/operations";

const TOTAL: ExportColumn<Named<ArrearsPropertyKey>> = { label: "Total arrears", kind: "amount", value: (r) => r.values.TotalArrears };

export function ArrearsByPropertyChart({ rows, loading }: { rows: Named<ArrearsPropertyKey>[]; loading: boolean }) {
    return (
        <StackedBars
            layout="rows"
            title="Arrears by property"
            help="Highest total arrears first, at the selected month end."
            rows={rows}
            series={TENANT_CHART}
            format={formatAmount}
            kind="amount"
            tick={moneyTick}
            total={TOTAL}
            loading={loading}
        />
    );
}
