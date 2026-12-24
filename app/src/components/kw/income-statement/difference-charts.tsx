import { useMemo } from "react";
import { Bar, BarChart, Cell, LabelList, ReferenceLine, XAxis, YAxis } from "recharts";
import { Info } from "lucide-react";
import { ChartPanel } from "@/components/kw/chart-panel";
import type { IncomeStatementData } from "@/components/kw/income-statement/data";
import { ChartTip } from "@/components/kw/chart-tip";
import { ChartTooltip } from "@/components/ui/chart";
import { ANIMATION, AXIS, BAR_GAP, END_RADIUS } from "@/lib/kw/chart-style";
import { COLOURS } from "@/lib/kw/constants";
import { exportTable } from "@/lib/kw/export";
import { formatAmount, formatChangePercent, formatMoneyShort, formatMonth } from "@/lib/kw/format";
import { differenceBars, type DifferenceBar } from "@/lib/kw/statement";

const COLOUR = { 1: COLOURS.favourable, [-1]: COLOURS.unfavourable, 0: COLOURS.notKnown } as const;
const signed = (v: number | null | undefined) => formatMoneyShort(v, { signed: true });

function DifferenceChart({ title, help, baseLabel, bars, loading, message }: { title: string; help: string; baseLabel: string; bars: DifferenceBar[]; loading: boolean; message?: string }) {
    const data = useMemo(() => bars.map((b) => ({ ...b, text: signed(b.value) })), [bars]);
    // Room for the amounts beside the longest bars.
    const [low, high] = [Math.min(0, ...bars.map((b) => b.value)), Math.max(0, ...bars.map((b) => b.value))];
    const room = (high - low) * 0.22;
    const tip = (b: DifferenceBar) => ({
        title: b.label,
        note: b.favourable === 0 ? undefined : b.favourable === 1 ? "favourable" : "unfavourable",
        rows: [
            { label: "Actual", value: formatAmount(b.actual) },
            { label: baseLabel, value: formatAmount(b.base) },
            { label: "Difference", value: `${formatAmount(b.value)} (${formatChangePercent(b.pct)})` },
        ],
    });
    return (
        <ChartPanel title={title} help={help} loading={loading} message={message ?? (bars.length === 0 ? "No amounts for this selection." : undefined)} minHeight={460}
            data={() =>
                exportTable<DifferenceBar>(
                    [
                        { label: "Line", value: (b) => b.label },
                        { label: "Actual", kind: "amount", value: (b) => b.actual },
                        { label: baseLabel, kind: "amount", value: (b) => b.base },
                        { label: "Difference", kind: "amount", value: (b) => b.value },
                        { label: "Difference %", kind: "percent", value: (b) => b.pct },
                    ],
                    bars,
                )
            }
        >
            <BarChart data={data} layout="vertical" margin={{ left: 0, right: 8, top: 4, bottom: 0 }} barCategoryGap={BAR_GAP}>
                <YAxis dataKey="label" type="category" width={150} interval={0} {...AXIS} />
                <XAxis type="number" domain={[low < 0 ? low - room : 0, high > 0 ? high + room : 0]} hide />
                <ReferenceLine x={0} stroke={COLOURS.notKnown} />
                <ChartTooltip cursor={{ fillOpacity: 0.4 }} content={<ChartTip build={tip} />} />
                <Bar dataKey="value" radius={END_RADIUS} {...ANIMATION}>
                    {data.map((b) => (
                        <Cell key={b.label} fill={COLOUR[b.favourable]} />
                    ))}
                    <LabelList dataKey="text" position="right" className="fill-foreground" />
                </Bar>
            </BarChart>
        </ChartPanel>
    );
}

export function BudgetVarianceChart({ lines, noi, isLoading }: IncomeStatementData) {
    const bars = useMemo(() => differenceBars(lines, "budget"), [lines]);
    return (
        <DifferenceChart
            title="Variance to budget by line"
            help={`NOI ${signed(noi?.variance)} (${formatChangePercent(noi?.variancePct)}). Green is favourable, red is unfavourable.`}
            baseLabel="Budget"
            bars={bars}
            loading={isLoading}
        />
    );
}

const priorLabel = (p: { start: string; end: string }) => (p.start === p.end ? formatMonth(p.end) : `${formatMonth(p.start)} to ${formatMonth(p.end)}`);

export function LastYearChart({ lines, noi, prior, hasPrior, isLoading }: IncomeStatementData) {
    const bars = useMemo(() => differenceBars(lines, "prior"), [lines]);
    const against = prior ? `Against ${priorLabel(prior)}.` : "Inception to date starts with the first month of data.";
    const missing = prior ? `No complete period last year${noi?.firstMonth ? `: the data starts in ${formatMonth(noi.firstMonth)}` : ""}.` : "Inception to date has no earlier period to compare with.";
    return (
        <DifferenceChart
            title="Change from the same period last year"
            help={hasPrior ? `${against} NOI ${signed(noi?.change)} (${formatChangePercent(noi?.changePct)}).` : against}
            baseLabel="Last year"
            bars={bars}
            loading={isLoading}
            message={hasPrior ? undefined : missing}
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
