import { useMemo } from "react";
import { Bar, BarChart, Cell, LabelList, ReferenceLine, XAxis, YAxis } from "recharts";
import { Info } from "lucide-react";
import { ChartPanel } from "@/components/kw/chart-panel";
import type { IncomeStatementData } from "@/components/kw/income-statement/data";
import { ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { COLOURS } from "@/lib/kw/constants";
import { formatAmount, formatMoneyShort, formatMonth, formatPercent } from "@/lib/kw/format";
import { differenceBars, type DifferenceBar } from "@/lib/kw/statement";

const CONFIG = { value: { label: "Difference" } };
const COLOUR = { 1: COLOURS.favourable, [-1]: COLOURS.unfavourable, 0: COLOURS.notKnown } as const;
const signed = (v: number | null | undefined) => formatMoneyShort(v, { signed: true });
const signedPct = (v: number | null | undefined) => (v !== null && v !== undefined && v > 0 ? `+${formatPercent(v)}` : formatPercent(v));

function DifferenceChart({ title, subtitle, baseLabel, bars, loading, message }: { title: string; subtitle: string; baseLabel: string; bars: DifferenceBar[]; loading: boolean; message?: string }) {
    const data = useMemo(() => bars.map((b) => ({ ...b, text: signed(b.value) })), [bars]);
    // Room for the amounts beside the longest bars.
    const [low, high] = [Math.min(0, ...bars.map((b) => b.value)), Math.max(0, ...bars.map((b) => b.value))];
    const room = (high - low) * 0.22;
    return (
        <ChartPanel title={title} subtitle={subtitle} loading={loading} message={message ?? (bars.length === 0 ? "No amounts for this selection." : undefined)} minHeight={460} config={CONFIG}>
            <BarChart data={data} layout="vertical" margin={{ left: 0, right: 8, top: 4, bottom: 0 }} barCategoryGap="22%" accessibilityLayer>
                <YAxis dataKey="label" type="category" width={150} tickLine={false} axisLine={false} interval={0} />
                <XAxis type="number" domain={[low < 0 ? low - room : 0, high > 0 ? high + room : 0]} hide />
                <ReferenceLine x={0} stroke={COLOURS.notKnown} />
                <ChartTooltip cursor={{ fillOpacity: 0.4 }} content={<ChartTooltipContent hideLabel formatter={(_v, _n, item) => <Details bar={item.payload as DifferenceBar} baseLabel={baseLabel} />} />} />
                <Bar dataKey="value" radius={2} isAnimationActive={false}>
                    {data.map((b) => (
                        <Cell key={b.label} fill={COLOUR[b.favourable]} />
                    ))}
                    <LabelList dataKey="text" position="right" className="fill-foreground" />
                </Bar>
            </BarChart>
        </ChartPanel>
    );
}

function Details({ bar, baseLabel }: { bar: DifferenceBar; baseLabel: string }) {
    const rows = [
        ["Actual", formatAmount(bar.actual)],
        [baseLabel, formatAmount(bar.base)],
        ["Difference", `${formatAmount(bar.value)} (${signedPct(bar.pct)})`],
    ];
    return (
        <div className="grid gap-1">
            <div className="font-medium">
                {bar.label}
                {bar.favourable !== 0 && ` · ${bar.favourable === 1 ? "favourable" : "unfavourable"}`}
            </div>
            {rows.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4">
                    <span className="text-muted-foreground">{label}</span>
                    <span className="tabular-nums">{value}</span>
                </div>
            ))}
        </div>
    );
}

export function BudgetVarianceChart({ lines, noi, isLoading }: IncomeStatementData) {
    const bars = useMemo(() => differenceBars(lines, "budget"), [lines]);
    return (
        <DifferenceChart
            title="Variance to budget by line"
            subtitle={`NOI ${signed(noi?.variance)} (${signedPct(noi?.variancePct)}). Green is favourable, red is unfavourable.`}
            baseLabel="Budget"
            bars={bars}
            loading={isLoading}
        />
    );
}

const priorLabel = (p: { start: string; end: string }) => (p.start === p.end ? formatMonth(p.end) : `${formatMonth(p.start)} to ${formatMonth(p.end)}`);

export function LastYearChart({ lines, noi, prior, hasPrior, isLoading }: IncomeStatementData) {
    const bars = useMemo(() => differenceBars(lines, "prior"), [lines]);
    const label = prior ? priorLabel(prior) : "";
    return (
        <DifferenceChart
            title="Change from the same period last year"
            subtitle={hasPrior ? `Against ${label}. NOI ${signed(noi?.change)} (${signedPct(noi?.changePct)}).` : `Against ${label}.`}
            baseLabel="Last year"
            bars={bars}
            loading={isLoading}
            message={hasPrior ? undefined : `No complete period last year${noi?.firstMonth ? `: the data starts in ${formatMonth(noi.firstMonth)}` : ""}.`}
        />
    );
}

/** Says when a different number of properties reports now than a year ago. */
export function LikeForLikeNote({ noi, prior, hasPrior, isLoading }: IncomeStatementData) {
    if (isLoading || !hasPrior || !prior || !noi?.properties || !noi.priorProperties || noi.properties === noi.priorProperties) return null;
    return (
        <p className="flex items-start gap-1.5 text-xs text-dis-muted-text">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
                Last year is not like-for-like: {noi.properties} properties report in the selected month, {noi.priorProperties} in {formatMonth(prior.end)}.
            </span>
        </p>
    );
}
