import { useMemo } from "react";
import { KpiCard, VegaVisual, useCssTheme } from "@microsoft/fabric-visuals";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useKwQuery } from "@/hooks/use-kw-query";
import { R1_KPI_MEASURES, columnIndex, numberOrNull, r1Query, type R1KpiKey, type TableLike } from "@/lib/kw/dax";
import { SPARK_SPEC, TREND_SPEC, readTrend, sparkTable, trendTable } from "@/lib/kw/r1-visuals";
import { useFilters } from "@/lib/kw/filters";
import { formatAmount, formatMoneyShort, formatMonth, formatPercent, formatPoints } from "@/lib/kw/format";
import { formatOption, type AskContext } from "@/lib/kw/ask";
import { AskCard } from "@/components/kw/ask-card";
import { PropertyCountNote } from "@/components/kw/property-count-note";

// KPI cards show short money ($71.2M); full amounts stay in R-2's table. Percentages use the model's 0.0%.
const PCT = "0.0%";
const money = (v: number | null) => formatMoneyShort(v);
/** "+$2.36M vs budget $97.3M": signed short variance, never accounting brackets. */
const vsBudget = (variance: number | null, budget: number | null) =>
    `${formatMoneyShort(variance, { signed: true })} vs budget ${formatMoneyShort(budget)}`;
const CHANGE_PCT = "+0.0%;-0.0%;0.0%";
const FAV = "var(--color-favourable)";
const UNFAV = "var(--color-unfavourable)";
const NEUTRAL = "var(--color-dis-muted-text)";

type Kpis = Record<R1KpiKey, number | null> & { periodStatus: string | null };

function readKpis(t: TableLike | undefined): Kpis | undefined {
    if (!t || t.rows.length === 0) return undefined;
    const row = t.rows[0];
    const out = {} as Kpis;
    for (const key of Object.keys(R1_KPI_MEASURES) as R1KpiKey[]) out[key] = numberOrNull(row[columnIndex(t, `kpi_${key}`)]);
    const s = row[columnIndex(t, "kpi_periodStatus")];
    out.periodStatus = typeof s === "string" ? s : null;
    return out;
}

const changeColor = (flag: number | null) => (flag === 1 ? FAV : flag === -1 ? UNFAV : NEUTRAL);
const arrow = (v: number | null) => (v === null ? undefined : v >= 0 ? "▲" : "▼");

function moneySubtext(pct: number | null, variance: number | null, budget: number | null): string {
    const vs = vsBudget(variance, budget);
    if (pct === null) return vs;
    const pctText = formatPercent(pct);
    const signed = pct > 0 && pctText !== "0.0%" ? `+${pctText}` : pctText;
    return `${signed} (${vs})`;
}

function marginSubtext(margin: number | null, budget: number | null): string | undefined {
    if (budget === null) return undefined;
    const base = `Budget ${(budget * 100).toFixed(1)}%`;
    return margin === null ? base : `${base}, ${formatPoints(margin - budget)} vs budget`;
}

/** R-1 Portfolio dashboard (app_plan.md section 6). */
export function PortfolioDashboard() {
    const theme = useCssTheme();
    const { filters, portfolios, properties, pickedMonth } = useFilters();
    // One query for cards, sparklines and trend, sent at once (no wait for the reporting-month lookup):
    // no month filter unless the user picked a month; the model then anchors on [Reporting month].
    const q = useKwQuery(r1Query({ ...filters, month: pickedMonth }));
    const k = useMemo(() => readKpis(q.table), [q.table]);
    const trend = useMemo(() => readTrend(q.table), [q.table]);

    const scope =
        (filters.property && properties.find((p) => p.value === filters.property)?.label) ||
        (filters.portfolio && portfolios.find((p) => p.value === filters.portfolio)?.label) ||
        "All portfolios";
    // The last trend month is the anchor month, so the label is right even before the reporting-month lookup returns.
    const shownMonth = filters.month ?? (trend.length ? trend[trend.length - 1].month : null);
    const periodLabel = `${filters.period}${shownMonth ? ` to ${formatMonth(shownMonth)}` : ""}`;
    const portfolio = formatOption(filters.portfolio, portfolios, "All portfolios") ?? "All portfolios";
    const property = formatOption(filters.property, properties);
    const cardContext = (metric: string, value: string, subtext?: string): AskContext => ({
        page: "Portfolio dashboard",
        metric,
        value,
        subtext,
        portfolio,
        property,
        month: shownMonth,
        period: filters.period,
    });
    const error = q.error;

    return (
        <div className="flex flex-col gap-5 p-6">
            <header className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-semibold text-dis-navy">Portfolio dashboard</h1>
                    <p className="text-sm text-dis-muted-text">
                        {scope} · {periodLabel}. How to read: each card shows the actual for the period and its change
                        against budget; green is favourable, red is unfavourable.
                    </p>
                </div>
                <div className="flex gap-2">
                    {k?.periodStatus === "Preliminary" && <Badge className="bg-env-dev text-white">Preliminary</Badge>}
                    {k?.unmapped !== null && k?.unmapped !== undefined && Math.abs(k.unmapped) > 0.005 && (
                        <Badge variant="outline" className="border-unfavourable text-unfavourable" title="Actuals on unmapped accounts">
                            Unmapped {formatAmount(k.unmapped)}
                        </Badge>
                    )}
                </div>
            </header>

            {error && (
                <Card className="border-unfavourable">
                    <CardContent className="text-sm text-unfavourable">The data could not be loaded. {error}</CardContent>
                </Card>
            )}

            <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4" aria-label="Key figures">
                {!k ? (
                    [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-44 rounded-xl bg-white" />)
                ) : (
                    <>
                        <AskCard
                            title="Total revenue"
                            context={cardContext("Total revenue", money(k.revenue), moneySubtext(k.revenueVariancePct, k.revenueVariance, k.revenueBudget))}
                        >
                            <KpiCard
                                header={{ title: "Total revenue", subtitle: periodLabel }}
                                theme={theme}
                                callout={{
                                    metric: { value: money(k.revenue) },
                                    change: {
                                        value: k.revenueVariancePct,
                                        format: CHANGE_PCT,
                                        color: changeColor(k.revenueFavourable),
                                        icon: arrow(k.revenueVariancePct),
                                        subtext: vsBudget(k.revenueVariance, k.revenueBudget),
                                    },
                                }}
                                chart={trend.length ? { data: sparkTable(trend, (r) => r.revenue, "Total revenue"), spec: SPARK_SPEC, theme } : undefined}
                            />
                        </AskCard>
                        <AskCard
                            title="Total operating expenses"
                            context={cardContext("Total operating expenses", money(k.opex), moneySubtext(k.opexVariancePct, k.opexVariance, k.opexBudget))}
                        >
                            <KpiCard
                                header={{ title: "Total operating expenses", subtitle: periodLabel }}
                                theme={theme}
                                callout={{
                                    metric: { value: money(k.opex) },
                                    change: {
                                        value: k.opexVariancePct,
                                        format: CHANGE_PCT,
                                        color: changeColor(k.opexFavourable),
                                        icon: arrow(k.opexVariancePct),
                                        subtext: vsBudget(k.opexVariance, k.opexBudget),
                                    },
                                }}
                                chart={trend.length ? { data: sparkTable(trend, (r) => r.opex, "Total operating expenses"), spec: SPARK_SPEC, theme } : undefined}
                            />
                        </AskCard>
                        <AskCard
                            title="NOI"
                            context={cardContext("NOI", money(k.noi), moneySubtext(k.noiVariancePct, k.noiVariance, k.noiBudget))}
                        >
                            <KpiCard
                                header={{ title: "NOI", subtitle: periodLabel }}
                                theme={theme}
                                callout={{
                                    metric: { value: money(k.noi) },
                                    change: {
                                        value: k.noiVariancePct,
                                        format: CHANGE_PCT,
                                        color: changeColor(k.noiFavourable),
                                        icon: arrow(k.noiVariancePct),
                                        subtext: vsBudget(k.noiVariance, k.noiBudget),
                                    },
                                }}
                                chart={trend.length ? { data: sparkTable(trend, (r) => r.noi, "NOI"), spec: SPARK_SPEC, theme } : undefined}
                            />
                        </AskCard>
                        <AskCard
                            title="NOI margin"
                            context={cardContext("NOI margin", formatPercent(k.noiMargin), marginSubtext(k.noiMargin, k.noiMarginBudget))}
                        >
                            <KpiCard
                                header={{ title: "NOI margin", subtitle: periodLabel }}
                                theme={theme}
                                callout={{
                                    metric: { value: k.noiMargin, format: PCT },
                                    metricSubtext: k.noiMarginBudget === null ? undefined : `Budget ${(k.noiMarginBudget * 100).toFixed(1)}%`,
                                    change:
                                        k.noiMargin === null || k.noiMarginBudget === null
                                            ? undefined
                                            : {
                                                  // percentage points vs the budget margin; a higher margin is favourable
                                                  value: formatPoints(k.noiMargin - k.noiMarginBudget),
                                                  color: changeColor(k.noiMargin - k.noiMarginBudget >= 0 ? 1 : -1),
                                                  icon: arrow(k.noiMargin - k.noiMarginBudget),
                                                  subtext: "vs budget",
                                              },
                                }}
                            />
                        </AskCard>
                    </>
                )}
            </section>

            <section aria-label="13-month trend">
                {q.isLoading ? (
                    <Skeleton className="h-80 rounded-xl bg-white" />
                ) : (
                    <VegaVisual
                        header={{
                            title: "NOI vs budget, last 13 months",
                            subtitle: "Monthly NOI. Dashed lines are preliminary months (after the reporting month).",
                        }}
                        spec={TREND_SPEC}
                        data={trendTable(trend)}
                        theme={theme}
                        style={{ height: 320 }}
                    />
                )}
                <PropertyCountNote points={trend} />
            </section>
        </div>
    );
}
