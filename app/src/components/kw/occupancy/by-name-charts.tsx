import { useMemo } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, XAxis, YAxis } from "recharts";
import { ChartPanel } from "@/components/kw/chart-panel";
import { ChartTip } from "@/components/kw/chart-tip";
import { ChartTooltip } from "@/components/ui/chart";
import { OCCUPANCY_CHART } from "@/lib/kw/chart-data";
import { ANIMATION, AXIS, GRID, fittedAxis, percentTick, tickLabels } from "@/lib/kw/chart-style";
import { COLOURS, OCCUPANCY_LABEL, type OccupancyKey } from "@/lib/kw/constants";
import { exportTable, type ExportColumn } from "@/lib/kw/export";
import { formatCount, formatPercent } from "@/lib/kw/format";
import type { Named } from "@/lib/kw/operations";

type Row = Named<OccupancyKey>;
const between = ({ values: v }: Row) => (v.Physical === null || v.Leased === null ? null : [Math.min(v.Physical, v.Leased), Math.max(v.Physical, v.Leased)]);
const tip = (r: Row) => ({
    title: r.name,
    rows: [
        ...OCCUPANCY_CHART.map((s) => ({ label: s.label, value: formatPercent(r.values[s.key]), colour: s.colour })),
        { label: OCCUPANCY_LABEL.Units, value: formatCount(r.values.Units) },
    ],
});
const COLUMNS: ExportColumn<Row>[] = [
    { label: "Name", value: (r) => r.name },
    ...OCCUPANCY_CHART.map((s) => ({ label: s.label, kind: "percent" as const, value: (r: Row) => r.values[s.key] })),
    { label: OCCUPANCY_LABEL.Units, kind: "count", value: (r) => r.values.Units },
];

/** A dot per measure and name: the shares lie close together, so bars from 0% would all look the same. */
function OccupancyDots({ title, help, rows, loading, minHeight }: { title: string; help: string; rows: Row[]; loading: boolean; minHeight: number }) {
    const axis = useMemo(() => fittedAxis(rows.flatMap((r) => OCCUPANCY_CHART.map((s) => r.values[s.key]))), [rows]);
    return (
        <ChartPanel
            title={title}
            help={`${help} The axis does not start at zero.`}
            loading={loading}
            legend={OCCUPANCY_CHART}
            data={() => exportTable(COLUMNS, rows)}
            minHeight={minHeight}
            message={rows.length === 0 ? "No residential units for this selection." : undefined}
        >
            <ComposedChart data={rows} layout="vertical" margin={{ left: 0, right: 16, top: 4, bottom: 0 }}>
                <CartesianGrid horizontal={false} {...GRID} />
                <YAxis dataKey="name" type="category" width={172} interval={0} {...AXIS} />
                <XAxis type="number" domain={axis.domain} ticks={axis.ticks} tickFormatter={tickLabels(axis.ticks, percentTick)} {...AXIS} />
                <ChartTooltip cursor={{ fillOpacity: 0.5 }} content={<ChartTip build={tip} />} />
                <Bar dataKey={between} barSize={2} fill={COLOURS.budget} {...ANIMATION} />
                {OCCUPANCY_CHART.map((s) => (
                    <Line
                        key={s.key}
                        dataKey={(r: Row) => r.values[s.key]}
                        name={s.label}
                        stroke="none"
                        dot={{ r: 4.5, fill: s.colour, stroke: "#ffffff", strokeWidth: 1 }}
                        activeDot={{ r: 5.5, fill: s.colour }}
                        {...ANIMATION}
                    />
                ))}
            </ComposedChart>
        </ChartPanel>
    );
}

export function OccupancyByPropertyChart({ rows, loading }: { rows: Row[]; loading: boolean }) {
    return <OccupancyDots title="Occupancy by property" help="Lowest physical occupancy first." rows={rows} loading={loading} minHeight={Math.max(300, 18 * rows.length + 110)} />;
}

export function OccupancyByUnitTypeChart({ rows, loading }: { rows: Row[]; loading: boolean }) {
    return <OccupancyDots title="Occupancy by unit type" help="Residential unit types." rows={rows} loading={loading} minHeight={320} />;
}
