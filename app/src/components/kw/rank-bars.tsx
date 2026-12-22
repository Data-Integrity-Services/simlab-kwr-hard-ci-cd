import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartPanel, type LegendItem } from "@/components/kw/chart-panel";
import { ChartTip, type Tip } from "@/components/kw/chart-tip";
import { ChartTooltip } from "@/components/ui/chart";
import { ANIMATION, AXIS, BAR_GAP, END_RADIUS, GRID, fittedAxis, tickLabels } from "@/lib/kw/chart-style";
import { COLOURS } from "@/lib/kw/constants";

/** One horizontal bar per name in the given order, all visible, coloured per row. A click anywhere on a row picks it. */
export function RankBars<T extends { name: string }>({
    title,
    help,
    rows,
    value,
    colour,
    label,
    tick,
    tip,
    legend,
    onPick,
    loading,
    message,
    rowHeight = 18,
    minHeight = 220,
}: {
    title: string;
    help: string;
    rows: T[];
    value: (r: T) => number | null;
    colour: (r: T) => string;
    /** Text at the end of the bar. */
    label?: (r: T) => string;
    /** Value on the axis, with a number of decimals. */
    tick: (v: number, decimals: number) => string;
    tip: (r: T) => Tip;
    legend?: LegendItem[];
    onPick?: (r: T) => void;
    loading?: boolean;
    message?: string;
    rowHeight?: number;
    minHeight?: number;
}) {
    const axis = useMemo(() => fittedAxis(rows.map(value), { zero: true }), [rows, value]);
    return (
        <ChartPanel title={title} help={help} loading={loading} message={message} legend={legend} minHeight={Math.max(minHeight, rowHeight * rows.length + 110)}>
            <BarChart
                data={rows}
                layout="vertical"
                margin={{ left: 0, right: label ? 48 : 16, top: 4, bottom: 0 }}
                barCategoryGap={BAR_GAP}
                className={onPick && "[&_.recharts-surface]:cursor-pointer"}
                onClick={({ activeIndex }) => {
                    const row = activeIndex === undefined || activeIndex === null ? undefined : rows[Number(activeIndex)];
                    if (row) onPick?.(row);
                }}
            >
                <CartesianGrid horizontal={false} {...GRID} />
                <YAxis dataKey="name" type="category" width={172} interval={0} {...AXIS} />
                <XAxis type="number" domain={axis.domain} ticks={axis.ticks} tickFormatter={tickLabels(axis.ticks, tick)} {...AXIS} />
                {axis.domain[0] < 0 && <ReferenceLine x={0} stroke={COLOURS.notKnown} />}
                <ChartTooltip cursor={{ fillOpacity: 0.5 }} content={<ChartTip build={tip} />} />
                <Bar dataKey={value} radius={END_RADIUS} maxBarSize={22} {...ANIMATION}>
                    {rows.map((r) => (
                        <Cell key={r.name} fill={colour(r)} />
                    ))}
                    {label && <LabelList valueAccessor={(e: { payload?: unknown }) => label(e.payload as T)} position="right" className="fill-foreground" />}
                </Bar>
            </BarChart>
        </ChartPanel>
    );
}
