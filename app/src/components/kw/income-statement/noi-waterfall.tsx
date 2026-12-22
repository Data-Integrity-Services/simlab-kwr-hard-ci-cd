import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, XAxis, YAxis } from "recharts";
import { ChartPanel } from "@/components/kw/chart-panel";
import type { IncomeStatementData } from "@/components/kw/income-statement/data";
import { ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { COLOURS } from "@/lib/kw/constants";
import { formatAmount, formatMoneyShort } from "@/lib/kw/format";
import { NO_AMOUNTS, waterfallSteps, type WaterfallStep } from "@/lib/kw/statement";

const CONFIG = { range: { label: "Amount" } };
const COLOUR = { total: COLOURS.actual, cost: COLOURS.notRenewed };

/** Total revenue, down by each operating expense line, to NOI. */
export function NoiWaterfall({ lines, totals, noi, isLoading }: IncomeStatementData) {
    const steps = useMemo(
        () => waterfallSteps(lines["Total operating expenses"], totals["Total revenue"], noi ?? NO_AMOUNTS).map((s) => ({ ...s, text: `${s.kind === "cost" ? "-" : ""}${formatMoneyShort(s.amount)}` })),
        [lines, totals, noi],
    );
    return (
        <ChartPanel
            title="From revenue to NOI"
            subtitle="Total revenue less each operating expense line."
            loading={isLoading}
            message={steps.length === 0 ? "No revenue or NOI for this selection." : undefined}
            minHeight={460}
            config={CONFIG}
            className="xl:col-span-2 2xl:col-span-1"
        >
            <BarChart data={steps} layout="vertical" margin={{ left: 0, right: 56, top: 4, bottom: 0 }} barCategoryGap="22%" accessibilityLayer>
                <CartesianGrid horizontal={false} />
                <YAxis dataKey="label" type="category" width={150} tickLine={false} axisLine={false} interval={0} />
                <XAxis type="number" tickFormatter={(v: number) => formatMoneyShort(v, { decimals: 0 })} tickLine={false} axisLine={false} />
                <ChartTooltip
                    cursor={{ fillOpacity: 0.4 }}
                    content={<ChartTooltipContent hideLabel formatter={(_v, _n, item) => <TooltipLine step={item.payload as WaterfallStep} />} />}
                />
                <Bar dataKey="range" radius={2} isAnimationActive={false}>
                    {steps.map((s) => (
                        <Cell key={s.label} fill={COLOUR[s.kind]} />
                    ))}
                    <LabelList dataKey="text" position="right" className="fill-foreground" />
                </Bar>
            </BarChart>
        </ChartPanel>
    );
}

function TooltipLine({ step }: { step: WaterfallStep }) {
    const rows = [["Actual", step.amount], ...(step.prior === null ? [] : [["Last year", step.prior], ["Change", step.change]])] as [string, number | null][];
    return (
        <div className="grid w-full gap-1">
            <div className="font-medium">{step.label}</div>
            {rows.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4">
                    <span className="text-muted-foreground">{label}</span>
                    <span className="tabular-nums">{formatAmount(value)}</span>
                </div>
            ))}
        </div>
    );
}
