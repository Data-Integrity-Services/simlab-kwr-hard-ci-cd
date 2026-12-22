import { useMemo } from "react";
import { ChartCard } from "@/components/kw/chart";
import { multiLineSpec, multiLineTable } from "@/lib/kw/charts";
import { TRADE_OUT_SERIES, type TRADE_OUT_LABEL } from "@/lib/kw/constants";
import type { MonthRow } from "@/lib/kw/operations";

const SPEC = multiLineSpec(TRADE_OUT_SERIES, "Trade-out %", ".1%");

export function TradeOutChart({ trend, loading }: { trend: MonthRow<keyof typeof TRADE_OUT_LABEL>[]; loading: boolean }) {
    const data = useMemo(
        () =>
            multiLineTable(
                trend.map((m) => ({
                    ...m,
                    values: {
                        New: m.values.TradeOutNew,
                        Renewal: m.values.TradeOutRenewal,
                        Blended: m.values.TradeOutBlended,
                    },
                })),
                TRADE_OUT_SERIES.map((s) => s.label),
            ),
        [trend],
    );
    return (
        <ChartCard
            title="Trade-out %, last 13 months"
            subtitle="Each month on its own. Dashed lines are preliminary."
            loading={loading}
            spec={SPEC}
            data={data}
            minHeight={300}
        />
    );
}
