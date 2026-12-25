import { MonthChart } from "@/components/kw/month-chart";
import { OCCUPANCY_CHART } from "@/lib/kw/chart-data";
import { percentTick } from "@/lib/kw/chart-style";
import { formatPercent } from "@/lib/kw/format";
import type { MonthRow } from "@/lib/kw/operations";

export function OccupancyTrendChart({ trend, loading }: { trend: MonthRow<"Physical" | "Leased">[]; loading: boolean }) {
    return (
        <MonthChart
            title="Occupancy trend"
            help="Last 13 months. Share of residential unit-days, each month on its own."
            rows={trend}
            series={OCCUPANCY_CHART}
            loading={loading}
            minHeight={300}
            format={formatPercent}
            kind="percent"
            tick={percentTick}
            className="flex-1"
        />
    );
}
