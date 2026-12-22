import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartPanel } from "@/components/kw/chart-panel";
import type { IncomeStatementData } from "@/components/kw/income-statement/data";
import { ChartTip } from "@/components/kw/chart-tip";
import { ChartTooltip } from "@/components/ui/chart";
import { ANIMATION, AXIS, BAR_GAP, BAR_RADIUS, GRID, fittedAxis, moneyTick, tickLabels } from "@/lib/kw/chart-style";
import { COLOURS } from "@/lib/kw/constants";
import { formatAmount, formatMoneyShort } from "@/lib/kw/format";
import { NO_AMOUNTS, waterfallLinks, waterfallSteps, type WaterfallStep } from "@/lib/kw/statement";

const COLOUR = { total: COLOURS.actual, cost: COLOURS.notRenewed };

const tip = (s: WaterfallStep) => ({
    title: s.label,
    rows: [
        { label: "Actual", value: formatAmount(s.amount) },
        ...(s.prior === null ? [] : [{ label: "Last year", value: formatAmount(s.prior) }, { label: "Change", value: formatAmount(s.change) }]),
    ],
});

/** Total revenue, down by each operating expense line, to NOI. */
export function NoiWaterfall({ lines, totals, noi, isLoading }: IncomeStatementData) {
    const steps = useMemo(
        () => waterfallSteps(lines["Total operating expenses"], totals["Total revenue"], noi ?? NO_AMOUNTS).map((s) => ({ ...s, text: `${s.kind === "cost" ? "-" : ""}${formatMoneyShort(s.amount)}` })),
        [lines, totals, noi],
    );
    const axis = useMemo(() => fittedAxis(steps.flatMap((s) => s.range), { zero: true }), [steps]);
    return (
        <ChartPanel
            title="From revenue to NOI"
            help="Total revenue less each operating expense line."
            loading={isLoading}
            message={steps.length === 0 ? "No revenue or NOI for this selection." : undefined}
            minHeight={460}
            className="xl:col-span-2 2xl:col-span-1"
        >
            <BarChart data={steps} layout="vertical" margin={{ left: 0, right: 56, top: 4, bottom: 0 }} barCategoryGap={BAR_GAP}>
                <CartesianGrid horizontal={false} {...GRID} />
                <YAxis dataKey="label" type="category" width={150} interval={0} {...AXIS} />
                <XAxis type="number" domain={axis.domain} ticks={axis.ticks} tickFormatter={tickLabels(axis.ticks, moneyTick)} {...AXIS} />
                {waterfallLinks(steps).map((l) => (
                    <ReferenceLine key={l.from} segment={[{ x: l.level, y: l.from }, { x: l.level, y: l.to }]} stroke={COLOURS.budget} strokeDasharray="2 2" zIndex={250} />
                ))}
                <ChartTooltip cursor={{ fillOpacity: 0.4 }} content={<ChartTip build={tip} />} />
                <Bar dataKey="range" radius={BAR_RADIUS} {...ANIMATION}>
                    {steps.map((s) => (
                        <Cell key={s.label} fill={COLOUR[s.kind]} />
                    ))}
                    <LabelList dataKey="text" position="right" className="fill-foreground" />
                </Bar>
            </BarChart>
        </ChartPanel>
    );
}
