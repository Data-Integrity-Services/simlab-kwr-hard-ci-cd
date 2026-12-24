import { useMemo } from "react";
import { MonthChart } from "@/components/kw/month-chart";
import type { NoiMonth } from "@/components/kw/trend/data";
import { NOI_SERIES, monthlyNoi, trailingNoi } from "@/lib/kw/chart-data";
import { moneyTick } from "@/lib/kw/chart-style";
import { formatAmount } from "@/lib/kw/format";

const LOOK = { series: NOI_SERIES, minHeight: 320, format: formatAmount, kind: "amount" as const, tick: moneyTick, className: "flex-1" };

export function TrailingNoiChart({ rows, loading }: { rows: NoiMonth[]; loading: boolean }) {
    const data = useMemo(() => trailingNoi(rows), [rows]);
    return (
        <MonthChart
            title="Trailing 12 months: NOI vs budget"
            help="Each point is the sum of the 12 months ending in that month, which smooths out seasonality."
            period="Trailing 12 months"
            rows={data}
            loading={loading}
            {...LOOK}
        />
    );
}

export function MonthlyNoiChart({ rows, loading }: { rows: NoiMonth[]; loading: boolean }) {
    const data = useMemo(() => monthlyNoi(rows), [rows]);
    return <MonthChart title="Month by month: NOI vs budget" help="NOI for each single month." period="Monthly" rows={data} loading={loading} {...LOOK} />;
}
