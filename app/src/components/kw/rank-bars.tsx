import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, DefaultZIndexes, LabelList, ReferenceLine, XAxis, YAxis, ZIndexLayer, usePlotArea } from "recharts";
import { ChartPanel, type LegendItem } from "@/components/kw/chart-panel";
import { ChartTip, type Tip } from "@/components/kw/chart-tip";
import { ChartTooltip } from "@/components/ui/chart";
import { ANIMATION, AXIS, BAR_GAP, END_RADIUS, GRID, fittedAxis, tickLabels } from "@/lib/kw/chart-style";
import { exportTable, type ExportColumn } from "@/lib/kw/export";
import { COLOURS } from "@/lib/kw/constants";

/** Over bars, axis names and labels (Recharts draws labels at 2000). */
const ABOVE_ALL = DefaultZIndexes.label + 1;

/**
 * One invisible strip per row, over its name, bar and label, that takes the click. The chart's own onClick reports
 * the row that was hovered last, which can be another row than the one clicked.
 */
function RowClicks<T extends { name: string }>({ rows, onPick }: { rows: T[]; onPick: (r: T) => void }) {
    const plot = usePlotArea();
    if (!plot) return null;
    const height = plot.height / rows.length;
    return (
        <ZIndexLayer zIndex={ABOVE_ALL}>
            {rows.map((r, i) => (
                <rect key={r.name} data-row={r.name} x={0} y={plot.y + i * height} width={plot.x + plot.width} height={height} fill="transparent" onClick={() => onPick(r)} />
            ))}
        </ZIndexLayer>
    );
}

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
    columns,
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
    /** Columns of an export: the name and the values of the bar and its tooltip. */
    columns: ExportColumn<T>[];
    onPick?: (r: T) => void;
    loading?: boolean;
    message?: string;
    rowHeight?: number;
    minHeight?: number;
}) {
    const axis = useMemo(() => fittedAxis(rows.map(value), { zero: true }), [rows, value]);
    return (
        <ChartPanel title={title} help={help} loading={loading} message={message} legend={legend} data={() => exportTable(columns, rows)} minHeight={Math.max(minHeight, rowHeight * rows.length + 110)}>
            <BarChart
                data={rows}
                layout="vertical"
                margin={{ left: 0, right: label ? 48 : 16, top: 4, bottom: 0 }}
                barCategoryGap={BAR_GAP}
                className={onPick && "[&_.recharts-surface]:cursor-pointer"}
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
                {onPick && <RowClicks rows={rows} onPick={onPick} />}
            </BarChart>
        </ChartPanel>
    );
}
