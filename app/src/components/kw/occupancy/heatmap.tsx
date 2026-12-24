import { useState, type MouseEvent } from "react";
import { CardActions } from "@/components/kw/card-actions";
import { CardHeading } from "@/components/kw/card-heading";
import { TipCard } from "@/components/kw/chart-tip";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { Heatmap } from "@/lib/kw/chart-data";
import { shade } from "@/lib/kw/chart-style";
import { OCCUPANCY_LABEL } from "@/lib/kw/constants";
import { exportTable } from "@/lib/kw/export";
import { formatMonth, formatPercent } from "@/lib/kw/format";

const HELP = "Lowest physical occupancy in the period first. Each month on its own. A blank cell means no residential units that month.";

/** Physical occupancy % by property and month: pale is the lowest value shown, dark the highest. */
export function OccupancyHeatmap({ heatmap: h, loading }: { heatmap: Heatmap; loading: boolean }) {
    const [over, setOver] = useState<{ row: number; month: number; x: number; y: number } | null>(null);
    if (loading) return <Skeleton className="h-96 rounded-xl bg-white" />;
    if (h.rows.length === 0) return null;
    const at = (v: number) => (h.high === h.low ? 0.5 : (v - h.low) / (h.high - h.low));
    const enter = (e: MouseEvent<HTMLElement>) => {
        const cell = (e.target as HTMLElement).closest<HTMLElement>("td");
        if (!cell) return setOver(null);
        const box = e.currentTarget.getBoundingClientRect(), r = cell.getBoundingClientRect();
        setOver({ row: Number(cell.dataset.row), month: Number(cell.dataset.month), x: r.left + r.width / 2 - box.left, y: r.top - box.top });
    };
    const data = () =>
        exportTable<Heatmap["rows"][number]>(
            [{ label: "Property", value: (r) => r.name }, ...h.months.map((m, j) => ({ label: formatMonth(m), kind: "percent" as const, value: (r: Heatmap["rows"][number]) => r.values[j] }))],
            h.rows,
            true,
        );
    const scaleBar = (
        <div className="flex items-center gap-2 text-xs text-dis-muted-text">
            {formatPercent(h.low)}
            <span className="h-2.5 w-28 rounded-full" style={{ background: `linear-gradient(to right, ${shade(0)}, ${shade(1)})` }} aria-hidden />
            {formatPercent(h.high)}
        </div>
    );
    const heatmapTable = (
        <table className="w-full min-w-[720px] table-fixed border-separate border-spacing-0.5 text-[11px]" aria-label="Physical occupancy % by property and month">
            <thead>
                <tr className="text-dis-muted-text">
                    <th className="w-44" aria-label="Property" />
                    {h.months.map((m) => (
                        <th key={m} scope="col" className="pb-1 font-normal">
                            {formatMonth(m).replace(" 20", " ")}
                        </th>
                    ))}
                </tr>
            </thead>
            <tbody>
                {h.rows.map((r, i) => (
                    <tr key={r.code}>
                        <th scope="row" className="truncate pr-2 text-right font-normal text-dis-muted-text">
                            {r.name}
                        </th>
                        {r.values.map((v, j) => (
                            <td
                                key={h.months[j]}
                                data-row={i}
                                data-month={j}
                                className="h-5 rounded text-center tabular-nums"
                                style={v === null ? undefined : { background: shade(at(v)), color: at(v) > 0.45 ? "#ffffff" : "#22406e" }}
                            >
                                {v === null ? "" : (v * 100).toFixed(1)}
                            </td>
                        ))}
                    </tr>
                ))}
            </tbody>
        </table>
    );
    return (
        <Card className="gap-3 py-4 shadow-none">
            <CardHeader className="flex flex-wrap items-center justify-between gap-2 px-4">
                <CardHeading title="Physical occupancy % by property and month" help={HELP} />
                <div className="flex items-center gap-2">
                    {scaleBar}
                    <CardActions
                        title="Physical occupancy % by property and month"
                        help={HELP}
                        kind="chart"
                        data={data}
                        preview={
                            <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto">
                                {scaleBar}
                                {heatmapTable}
                            </div>
                        }
                    />
                </div>
            </CardHeader>
            <CardContent className="overflow-x-auto px-4">
                <div className="relative min-w-[720px]" onMouseOver={enter} onMouseLeave={() => setOver(null)}>
                    {heatmapTable}
                    {over && (
                        <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full pb-1 whitespace-nowrap" style={{ left: over.x, top: over.y }}>
                            <TipCard
                                title={h.rows[over.row].name}
                                note={formatMonth(h.months[over.month])}
                                rows={[{ label: OCCUPANCY_LABEL.Physical, value: formatPercent(h.rows[over.row].values[over.month]) }]}
                            />
                        </div>
                    )}
                </div>
            </CardContent>
        </Card>
    );
}
