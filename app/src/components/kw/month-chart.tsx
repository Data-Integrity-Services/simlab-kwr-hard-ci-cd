import { useId, useMemo } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, XAxis, YAxis } from "recharts";
import { ChartPanel } from "@/components/kw/chart-panel";
import { ChartTip } from "@/components/kw/chart-tip";
import { ChartTooltip } from "@/components/ui/chart";
import { preliminaryRange, type ChartSeries } from "@/lib/kw/chart-data";
import { ANIMATION, AREA_OPACITY, AXIS, DASH, GRID, LINE, PRELIMINARY, fittedAxis, tickLabels } from "@/lib/kw/chart-style";
import { exportTable, type ValueKind } from "@/lib/kw/export";
import { formatMonth } from "@/lib/kw/format";
import type { MonthRow } from "@/lib/kw/operations";

const shortMonth = (key: string) => formatMonth(key).replace(" 20", " ");

/** Monthly lines and gradient areas, with preliminary months shaded. */
export function MonthChart<K extends string>({
    title,
    help,
    period,
    rows,
    series,
    loading,
    minHeight,
    format,
    kind,
    tick,
    className,
}: {
    title: string;
    help: string;
    period?: string;
    rows: MonthRow<K>[];
    series: ChartSeries<K>[];
    loading: boolean;
    minHeight: number;
    /** Value in the tooltip. */
    format: (v: number | null) => string;
    /** Kind of value in an export. */
    kind: ValueKind;
    /** Value on the axis, with a number of decimals. */
    tick: (v: number, decimals: number) => string;
    className?: string;
}) {
    const id = useId().replace(/:/g, "");
    const axis = useMemo(() => fittedAxis(rows.flatMap((r) => series.map((s) => r.values[s.key]))), [rows, series]);
    const preliminary = preliminaryRange(rows);
    const legend = [
        ...series.map((s) => ({ label: s.label, colour: s.colour, mark: s.kind === "dashed" ? ("dashed" as const) : undefined })),
        ...(preliminary ? [{ label: "Preliminary months", colour: PRELIMINARY.fill, mark: "shade" as const }] : []),
    ];
    const tip = (r: MonthRow<K>) => ({
        title: formatMonth(r.month),
        note: r.preliminary ? "preliminary" : undefined,
        rows: series.map((x) => ({ label: x.label, value: format(r.values[x.key]), colour: x.colour })),
    });
    return (
        <ChartPanel
            title={title}
            help={`${help} The axis does not start at zero.`}
            period={period}
            loading={loading}
            message={rows.length === 0 ? "No months for this selection." : undefined}
            minHeight={minHeight}
            legend={legend}
            data={() =>
                exportTable<MonthRow<K>>(
                    [
                        { label: "Month", kind: "month", value: (r) => r.month },
                        ...series.map((s) => ({ label: s.label, kind, value: (r: MonthRow<K>) => r.values[s.key] })),
                        { label: "Preliminary", value: (r) => (r.preliminary ? "Yes" : "No") },
                    ],
                    rows,
                    true,
                )
            }
            className={className}
        >
            <ComposedChart data={rows} margin={{ left: 0, right: 16, top: 8, bottom: 0 }}>
                <defs>
                    {series.map((s, i) => (
                        <linearGradient key={s.key} id={`${id}-${i}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={s.colour} stopOpacity={AREA_OPACITY.top} />
                            <stop offset="100%" stopColor={s.colour} stopOpacity={AREA_OPACITY.bottom} />
                        </linearGradient>
                    ))}
                </defs>
                <CartesianGrid vertical={false} {...GRID} />
                <XAxis dataKey="month" tickFormatter={shortMonth} minTickGap={24} padding={{ left: 8, right: 8 }} {...AXIS} />
                <YAxis width="auto" domain={axis.domain} ticks={axis.ticks} tickFormatter={tickLabels(axis.ticks, tick)} {...AXIS} />
                {preliminary && <ReferenceArea x1={preliminary.from} x2={preliminary.to} {...PRELIMINARY} />}
                <ChartTooltip content={<ChartTip build={tip} />} />
                {series.map((s, i) => {
                    const common = { dataKey: (r: MonthRow<K>) => r.values[s.key], name: s.label, stroke: s.colour, ...LINE, ...ANIMATION };
                    return s.kind === "area" ? (
                        <Area key={s.key} type="monotone" fill={`url(#${id}-${i})`} activeDot={{ r: 4 }} {...common} />
                    ) : (
                        <Line
                            key={s.key}
                            type="monotone"
                            strokeDasharray={s.kind === "dashed" ? DASH : undefined}
                            dot={s.kind === "dots" ? { r: 3, fill: s.colour, strokeWidth: 0 } : false}
                            activeDot={{ r: 4 }}
                            {...common}
                        />
                    );
                })}
            </ComposedChart>
        </ChartPanel>
    );
}
