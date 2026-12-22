import { KpiCard, useCssTheme } from "@microsoft/fabric-visuals";
import { Skeleton } from "@/components/ui/skeleton";
import type { DashboardKpis } from "@/components/kw/dashboard/data";
import { CHANGE_COLOUR, FORMAT } from "@/lib/kw/constants";
import { formatMoneyShort, formatPoints } from "@/lib/kw/format";
import { SPARK_SPEC, sparkTable, type TrendRow } from "@/lib/kw/r1-visuals";

const changeColour = (flag: number | null) => (flag === 1 ? CHANGE_COLOUR.favourable : flag === -1 ? CHANGE_COLOUR.unfavourable : CHANGE_COLOUR.neutral);
const arrow = (v: number | null) => (v === null ? undefined : v >= 0 ? "▲" : "▼");
/** "+$2.36M vs budget $97.3M": signed short variance, never accounting brackets. */
const vsBudget = (variance: number | null, budget: number | null) =>
    `${formatMoneyShort(variance, { signed: true })} vs budget ${formatMoneyShort(budget)}`;

const MONEY_CARDS = [
    { key: "revenue", title: "Total revenue" },
    { key: "opex", title: "Total operating expenses" },
    { key: "noi", title: "NOI" },
] as const;

/** Revenue, opex, NOI (short money, change vs budget, sparkline) and NOI margin. */
export function DashboardKpiCards({ kpis: k, trend, periodLabel }: { kpis: DashboardKpis | undefined; trend: TrendRow[]; periodLabel: string }) {
    const theme = useCssTheme();
    return (
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4" aria-label="Key figures">
            {!k ? (
                [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-44 rounded-xl bg-white" />)
            ) : (
                <>
                    {MONEY_CARDS.map(({ key, title }) => (
                        <KpiCard
                            key={key}
                            header={{ title, subtitle: periodLabel }}
                            theme={theme}
                            callout={{
                                metric: { value: formatMoneyShort(k[key]) },
                                change: {
                                    value: k[`${key}VariancePct`],
                                    format: FORMAT.changePercent,
                                    color: changeColour(k[`${key}Favourable`]),
                                    icon: arrow(k[`${key}VariancePct`]),
                                    subtext: vsBudget(k[`${key}Variance`], k[`${key}Budget`]),
                                },
                            }}
                            chart={trend.length ? { data: sparkTable(trend, (r) => r[key], title), spec: SPARK_SPEC, theme } : undefined}
                        />
                    ))}
                    <KpiCard
                        header={{ title: "NOI margin", subtitle: periodLabel }}
                        theme={theme}
                        callout={{
                            metric: { value: k.noiMargin, format: FORMAT.percent },
                            metricSubtext: k.noiMarginBudget === null ? undefined : `Budget ${(k.noiMarginBudget * 100).toFixed(1)}%`,
                            change:
                                k.noiMargin === null || k.noiMarginBudget === null
                                    ? undefined
                                    : {
                                          // percentage points vs the budget margin; a higher margin is favourable
                                          value: formatPoints(k.noiMargin - k.noiMarginBudget),
                                          color: changeColour(k.noiMargin - k.noiMarginBudget >= 0 ? 1 : -1),
                                          icon: arrow(k.noiMargin - k.noiMarginBudget),
                                          subtext: "vs budget",
                                      },
                        }}
                    />
                </>
            )}
        </section>
    );
}
