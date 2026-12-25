import type { DashboardKpis } from "@/components/kw/dashboard/data";
import { Kpi, KpiRow } from "@/components/kw/kpi";
import { MessageCard } from "@/components/kw/message-card";
import { Sparkline } from "@/components/kw/sparkline";
import { formatChangePercent, formatMoneyShort, formatPercent, formatPoints } from "@/lib/kw/format";
import type { TrendRow } from "@/lib/kw/r1-visuals";
import { favourable } from "@/lib/kw/statement";
import { cn } from "@/lib/utils";

const MONEY_CARDS = [
    { key: "revenue", title: "Total revenue", rule: "higher" },
    { key: "opex", title: "Total operating expenses", rule: "lower" },
    { key: "noi", title: "NOI", rule: "higher" },
] as const;

/** "▲ +1.4%  +$2.3M vs budget": green or red by effect, 1 favourable and -1 unfavourable. */
function ChangeLine({ change, flag, text }: { change: string; flag: number | null; text: string }) {
    return (
        <p className="flex flex-wrap gap-x-1.5">
            <span className={cn("font-semibold tabular-nums", flag === 1 ? "text-favourable" : flag === -1 ? "text-unfavourable" : "text-dis-muted-text")}>
                {change.startsWith("-") ? "▼ " : change.startsWith("+") ? "▲ " : ""}{change}
            </span>
            <span>{text}</span>
        </p>
    );
}

/** A margin change that shows as 0.0 pts is neither good nor bad. */
const pointsFlag = (diff: number) => (formatPoints(diff) === "0.0 pts" ? 0 : diff > 0 ? 1 : -1);

/** Revenue, opex, NOI (change against budget and last year, sparkline) and NOI margin. */
export function DashboardKpiCards({ kpis: k, trend }: { kpis: DashboardKpis | null | undefined; trend: TrendRow[] }) {
    if (k === null) return <MessageCard>No data for this selection.</MessageCard>;
    const fallbackMonth = trend.length ? trend[trend.length - 1].month : null;
    const marginBudget =
        k && k.noiMargin !== null && k.noiMarginBudget !== null
            ? `${formatPoints(k.noiMargin - k.noiMarginBudget)} vs budget ${formatPercent(k.noiMarginBudget)}`
            : null;
    const marginLy = k && k.noiMarginLyChange !== null ? `${formatPoints(k.noiMarginLyChange)} vs last year ${formatPercent(k.noiMarginLy)}` : null;
    const marginDetail = [marginBudget, marginLy].filter(Boolean).join("; ") || undefined;
    return (
        <KpiRow loading={!k} count={4}>
            {k && (
                <>
                    {MONEY_CARDS.map(({ key, title, rule }) => {
                        const lyPct = k[`${key}LyChangePct`];
                        const budgetText = `${formatChangePercent(k[`${key}VariancePct`])} ${formatMoneyShort(k[`${key}Variance`], { signed: true })} vs budget`;
                        const lyText = lyPct !== null ? `${formatChangePercent(lyPct)} ${formatMoneyShort(k[`${key}LyChange`], { signed: true })} vs last year` : null;
                        const detail = [budgetText, lyText].filter(Boolean).join("; ");
                        return (
                            <Kpi
                                key={key}
                                title={title}
                                value={formatMoneyShort(k[key])}
                                help={`Budget ${formatMoneyShort(k[`${key}Budget`])}${lyPct === null ? "" : `, same period last year ${formatMoneyShort(k[`${key}Ly`])}`}. The line shows the last 13 months.`}
                                visual={trend.length > 0 && <Sparkline values={trend.map((r) => r[key])} label={`${title}, last 13 months`} />}
                                fallbackMonth={fallbackMonth}
                                detail={detail}
                            >
                                <ChangeLine change={formatChangePercent(k[`${key}VariancePct`])} flag={k[`${key}Favourable`]} text={`${formatMoneyShort(k[`${key}Variance`], { signed: true })} vs budget`} />
                                {lyPct !== null && (
                                    <ChangeLine change={formatChangePercent(lyPct)} flag={favourable(k[`${key}LyChange`], rule)} text={`${formatMoneyShort(k[`${key}LyChange`], { signed: true })} vs last year`} />
                                )}
                            </Kpi>
                        );
                    })}
                    <Kpi
                        title="NOI margin"
                        value={formatPercent(k.noiMargin)}
                        help="NOI divided by total revenue. The change is in percentage points."
                        fallbackMonth={fallbackMonth}
                        detail={marginDetail}
                    >
                        {k.noiMargin !== null && k.noiMarginBudget !== null && (
                            <ChangeLine
                                change={formatPoints(k.noiMargin - k.noiMarginBudget)}
                                flag={pointsFlag(k.noiMargin - k.noiMarginBudget)}
                                text={`vs budget ${formatPercent(k.noiMarginBudget)}`}
                            />
                        )}
                        {k.noiMarginLyChange !== null && (
                            <ChangeLine change={formatPoints(k.noiMarginLyChange)} flag={pointsFlag(k.noiMarginLyChange)} text={`vs last year ${formatPercent(k.noiMarginLy)}`} />
                        )}
                    </Kpi>
                </>
            )}
        </KpiRow>
    );
}
