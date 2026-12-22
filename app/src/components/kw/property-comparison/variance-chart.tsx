import { useMemo } from "react";
import { ChartCard } from "@/components/kw/chart";
import { varianceBarSpec, varianceBarTable } from "@/lib/kw/charts";
import { clickedCode, type PropertyRow, type RankOrder } from "@/lib/kw/comparison";
import { useFilters } from "@/lib/kw/filters";

/** One compact bar per property, all visible: no category scrolling inside the chart. */
const ALL_BARS = { disableCategoricalScroll: true };

export function PropertyVarianceChart({ rows, order }: { rows: PropertyRow[]; order: RankOrder }) {
    const { drillToProperty } = useFilters();
    const spec = useMemo(() => varianceBarSpec(rows.map((r) => r.name)), [rows]);
    const data = useMemo(() => varianceBarTable(rows.map((r) => ({ code: r.code, name: r.name, variance: r.noiVariance }))), [rows]);
    return (
        <ChartCard
            title="NOI variance by property"
            help={`${order === "worst" ? "Worst" : "Best"} first. Green is above budget, red is below. Click a bar to open that property's income statement.`}
            spec={spec}
            data={data}
            selectableFields={["code"]}
            onInteraction={(events) => {
                const code = clickedCode(events);
                if (code) drillToProperty(code);
            }}
            capabilities={ALL_BARS}
            minHeight={Math.max(260, 18 * rows.length + 90)}
        />
    );
}
