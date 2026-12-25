import { useMemo } from "react";
import { Bar, BarChart, BarStack, CartesianGrid, LabelList, ReferenceArea, XAxis, YAxis } from "recharts";
import { ChartPanel } from "@/components/kw/chart-panel";
import { ChartTip } from "@/components/kw/chart-tip";
import { ChartTooltip } from "@/components/ui/chart";
import type { ChartSeries } from "@/lib/kw/chart-data";
import { displayValue, exportTable, type ExportColumn, type ValueKind } from "@/lib/kw/export";
import { ANIMATION, AXIS, BAR_GAP, BAR_RADIUS, END_RADIUS, GAP, GRID, PRELIMINARY, fittedAxis, tickLabels } from "@/lib/kw/chart-style";
import { formatMonth } from "@/lib/kw/format";

export interface StackRow<K extends string> {
    name: string;
    /** yyyy-mm-01 when the bar is a month. */
    month?: string;
    preliminary?: boolean;
    values: Record<K, number | null>;
}

interface Props<K extends string, R extends StackRow<K>> {
    title: string;
    help: string;
    rows: R[];
    series: Pick<ChartSeries<K>, "key" | "label" | "colour">[];
    /** Value in the tooltip. */
    format: (v: number | null) => string;
    /** Value on the axis, with a number of decimals. */
    tick: (v: number, decimals: number) => string;
    /** Kind of value in an export. */
    kind: ValueKind;
    /** The model's total, last in the tooltip and the export. */
    total?: ExportColumn<R>;
    /** Values inside the parts. */
    labels?: boolean;
    loading: boolean;
    message?: string;
    minHeight?: number;
}

/** Stacked bars with the whole stack rounded: "rows" = one horizontal bar per name (all visible), "columns" = one per month. */
export function StackedBars<K extends string, R extends StackRow<K>>({ layout, title, help, rows, series, format, kind, tick, total, labels, loading, message, minHeight = 300 }: Props<K, R> & { layout: "rows" | "columns" }) {
    const flat = layout === "rows";
    const firstPrelim = flat ? -1 : rows.findIndex((r) => r.preliminary);
    const hasPreliminary = firstPrelim >= 0;
    const legend = [
        ...series,
        ...(hasPreliminary ? [{ label: "Preliminary months", colour: PRELIMINARY.fill, mark: "shade" as const }] : []),
    ];
    // The axis has to hold the whole stack; the sum only sets its length and is never shown.
    const axis = useMemo(() => fittedAxis(rows.map((r) => series.reduce((sum, s) => sum + Math.max(0, r.values[s.key] ?? 0), 0)), { zero: true }), [rows, series]);
    const tip = (r: R) => ({
        title: r.month ? formatMonth(r.month) : r.name,
        note: r.preliminary ? "preliminary" : undefined,
        rows: [...series.map((s) => ({ label: s.label, value: format(r.values[s.key]), colour: s.colour })), ...(total ? [{ label: total.label, value: displayValue(total.value(r), total.kind) }] : [])],
    });
    const names = { dataKey: "name", type: "category" as const, ...AXIS };
    const values = { type: "number" as const, domain: axis.domain, ticks: axis.ticks, tickFormatter: tickLabels(axis.ticks, tick), ...AXIS };
    return (
        <ChartPanel
            title={title}
            help={help}
            loading={loading}
            message={message ?? (rows.length === 0 ? "Nothing to show for this selection." : undefined)}
            legend={legend}
            data={() =>
                exportTable<R>(
                    [
                        flat ? { label: "Property", value: (r) => r.name } : { label: "Month", kind: "month", value: (r) => r.month ?? null },
                        ...series.map((s) => ({ label: s.label, kind, value: (r: R) => r.values[s.key] })),
                        ...(total ? [total] : []),
                        ...(!flat && rows.some((r) => r.preliminary !== undefined) ? [{ label: "Preliminary", value: (r: R) => (r.preliminary ? "Yes" : "No") }] : []),
                    ],
                    rows,
                    !flat,
                )
            }
            minHeight={flat ? Math.max(minHeight, 18 * rows.length + 110) : minHeight}
            className={flat ? undefined : "flex-1"}
        >
            <BarChart data={rows} layout={flat ? "vertical" : "horizontal"} margin={{ left: 0, right: 16, top: 8, bottom: 0 }} barCategoryGap={BAR_GAP}>
                <CartesianGrid horizontal={!flat} vertical={flat} {...GRID} />
                {flat ? <YAxis width={172} interval={0} {...names} /> : <YAxis width="auto" {...values} />}
                {flat ? <XAxis {...values} /> : <XAxis minTickGap={8} {...names} />}
                {hasPreliminary && <ReferenceArea x1={rows[firstPrelim].name} x2={rows[rows.length - 1].name} {...PRELIMINARY} />}
                <ChartTooltip cursor={{ fillOpacity: 0.5 }} content={<ChartTip build={tip} />} />
                <BarStack radius={flat ? END_RADIUS : [BAR_RADIUS, BAR_RADIUS, 0, 0]}>
                    {series.map((s) => (
                        <Bar key={s.key} dataKey={(r: R) => r.values[s.key]} name={s.label} fill={s.colour} maxBarSize={flat ? 22 : 72} {...GAP} {...ANIMATION}>
                            {labels && (
                                <LabelList
                                    valueAccessor={(e: { payload?: unknown }) => {
                                        const v = (e.payload as R).values[s.key];
                                        return v ? format(v) : "";
                                    }}
                                    position="center"
                                    className="fill-white"
                                    stroke="none"
                                />
                            )}
                        </Bar>
                    ))}
                </BarStack>
            </BarChart>
        </ChartPanel>
    );
}
