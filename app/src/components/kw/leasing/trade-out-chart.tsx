import { MonthChart } from "@/components/kw/month-chart";
import { TRADE_OUT_CHART } from "@/lib/kw/chart-data";
import { percentTick } from "@/lib/kw/chart-style";
import { formatPercent } from "@/lib/kw/format";
import type { MonthRow } from "@/lib/kw/operations";

export function TradeOutChart({ trend, loading }: { trend: MonthRow<"TradeOutNew" | "TradeOutRenewal" | "TradeOutBlended">[]; loading: boolean }) {
    return (
        <MonthChart
            title="Trade-out %"
            help="Last 13 months. In-band leases only, each month on its own."
            rows={trend}
            series={TRADE_OUT_CHART}
            loading={loading}
            minHeight={300}
            format={formatPercent}
            kind="percent"
            tick={percentTick}
            className="flex-1"
        />
    );
}
