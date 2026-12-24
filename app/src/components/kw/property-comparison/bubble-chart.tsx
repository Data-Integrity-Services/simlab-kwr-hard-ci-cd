import { useMemo } from "react";
import { CartesianGrid, Cell, ReferenceLine, Scatter, ScatterChart, XAxis, YAxis, ZAxis } from "recharts";
import { ChartPanel } from "@/components/kw/chart-panel";
import { ChartTip } from "@/components/kw/chart-tip";
import { VARIANCE_COLUMNS, VARIANCE_LEGEND, varianceColour, varianceTip } from "@/components/kw/property-comparison/variance-style";
import { ChartTooltip } from "@/components/ui/chart";
import { propertyBubbles } from "@/lib/kw/chart-data";
import { ANIMATION, AXIS, GAP, GRID, fittedAxis, percentTick, tickLabels } from "@/lib/kw/chart-style";
import type { PropertyRow } from "@/lib/kw/comparison";
import { COLOURS } from "@/lib/kw/constants";
import { exportTable } from "@/lib/kw/export";
import { useFilters } from "@/lib/kw/filters";

/** Every property at once: far left misses its budget, low earns little of its revenue, large matters most. */
export function PropertyBubbleChart({ rows }: { rows: PropertyRow[] }) {
    const { drillToProperty } = useFilters();
    const { bubbles, left } = useMemo(() => propertyBubbles(rows), [rows]);
    const x = useMemo(() => fittedAxis(bubbles.map((b) => b.noiVariancePct), { zero: true, steps: 6 }), [bubbles]);
    const y = useMemo(() => fittedAxis(bubbles.map((b) => b.noiMargin)), [bubbles]);
    return (
        <ChartPanel
            title="NOI variance and margin by property"
            help={`Left to right: NOI variance % against budget. Bottom to top: NOI margin (the axis does not start at zero). Bubble size: NOI. Click a bubble to open that property's income statement.${left ? ` ${left} without a budget or margin not shown; see the table.` : ""}`}
            legend={VARIANCE_LEGEND}
            data={() => exportTable(VARIANCE_COLUMNS, bubbles)}
            minHeight={380}
            message={bubbles.length === 0 ? "No properties with a budget for this selection." : undefined}
        >
            <ScatterChart margin={{ left: 0, right: 24, top: 16, bottom: 16 }}>
                <CartesianGrid {...GRID} />
                <XAxis
                    dataKey="noiVariancePct"
                    type="number"
                    domain={x.domain}
                    ticks={x.ticks}
                    tickFormatter={tickLabels(x.ticks, percentTick)}
                    label={{ value: "NOI variance %", position: "insideBottom", offset: -10, fontSize: 11 }}
                    {...AXIS}
                />
                <YAxis
                    dataKey="noiMargin"
                    type="number"
                    width={56}
                    domain={y.domain}
                    ticks={y.ticks}
                    tickFormatter={tickLabels(y.ticks, percentTick)}
                    label={{ value: "NOI margin", angle: -90, position: "insideLeft", fontSize: 11 }}
                    {...AXIS}
                />
                <ZAxis dataKey="size" range={[30, 900]} domain={[0, "dataMax"]} />
                <ReferenceLine x={0} stroke={COLOURS.notKnown} />
                <ChartTooltip cursor={false} content={<ChartTip build={varianceTip} />} />
                <Scatter data={bubbles} className="cursor-pointer" onClick={(p: { payload?: unknown }) => drillToProperty((p.payload as PropertyRow).code)} {...ANIMATION}>
                    {bubbles.map((b) => (
                        <Cell key={b.code} fill={varianceColour(b)} fillOpacity={0.7} {...GAP} />
                    ))}
                </Scatter>
            </ScatterChart>
        </ChartPanel>
    );
}
