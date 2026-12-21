import { useMemo, useState } from "react";
import { VegaVisual, useCssTheme } from "@microsoft/fabric-visuals";
import { ChevronRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ErrorCard } from "@/components/kw/error-card";
import { PageHeader } from "@/components/kw/page-header";
import { useKwQuery } from "@/hooks/use-kw-query";
import { varianceBarSpec, varianceBarTable } from "@/lib/kw/charts";
import { clickedCode, rankProperties, readProperties, type RankOrder } from "@/lib/kw/comparison";
import { r3Query } from "@/lib/kw/dax";
import { useFilters } from "@/lib/kw/filters";
import { formatAmount, formatPercent } from "@/lib/kw/format";
import { favourable } from "@/lib/kw/statement";
import { cn } from "@/lib/utils";

/** R-3 Property comparison: NOI variance by property, worst first; click to open R-2 for that property. */
export function PropertyComparison() {
    const theme = useCssTheme();
    const { filters, portfolios, drillToProperty } = useFilters();
    const [order, setOrder] = useState<RankOrder>("worst");
    const ready = filters.month !== null;
    const q = useKwQuery(ready ? r3Query(filters) : null);
    const rows = useMemo(() => rankProperties(readProperties(q.table), order), [q.table, order]);
    const spec = useMemo(() => varianceBarSpec(rows.map((r) => r.name)), [rows]);
    const data = useMemo(
        () => varianceBarTable(rows.map((r) => ({ code: r.code, name: r.name, variance: r.noiVariance }))),
        [rows],
    );
    const scope = (filters.portfolio && portfolios.find((p) => p.value === filters.portfolio)?.label) || "All portfolios";

    return (
        <div className="flex flex-col gap-4 p-6">
            <PageHeader
                title="Property comparison"
                scopeOverride={`${scope}, all properties`}
                help="NOI variance against budget by property, ranked by amount. Click a bar or a row to open that property's income statement."
            >
                <Tabs value={order} onValueChange={(v) => setOrder(v as RankOrder)}>
                    <TabsList>
                        <TabsTrigger value="worst">Worst first</TabsTrigger>
                        <TabsTrigger value="best">Best first</TabsTrigger>
                    </TabsList>
                </Tabs>
            </PageHeader>

            {q.error && <ErrorCard message={q.error} />}

            {q.isLoading || !ready ? (
                <Skeleton className="h-[480px] rounded-xl bg-white" />
            ) : rows.length === 0 ? (
                <Card>
                    <CardContent className="text-sm text-dis-muted-text">No properties with NOI for this selection.</CardContent>
                </Card>
            ) : (
                <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
                    <VegaVisual
                        header={{ title: "NOI variance by property", subtitle: `${order === "worst" ? "Worst" : "Best"} first` }}
                        spec={spec}
                        data={data}
                        theme={theme}
                        selectableFields={["code"]}
                        onInteraction={(events) => {
                            const code = clickedCode(events);
                            if (code) drillToProperty(code);
                        }}
                        // one compact bar per property, all visible: no category scrolling inside the chart
                        capabilities={{ disableCategoricalScroll: true }}
                        style={{ height: Math.max(260, 18 * rows.length + 90) }}
                    />
                    <Card className="py-0">
                        <CardContent className="overflow-auto px-0">
                            <Table>
                                <TableHeader className="bg-white">
                                    <TableRow>
                                        <TableHead className="w-10 text-right">#</TableHead>
                                        <TableHead>Property</TableHead>
                                        <TableHead className="text-right">NOI</TableHead>
                                        <TableHead className="text-right">NOI budget</TableHead>
                                        <TableHead className="text-right">Variance</TableHead>
                                        <TableHead className="text-right">Variance %</TableHead>
                                        <TableHead className="text-right">NOI margin</TableHead>
                                        <TableHead className="w-6" />
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {rows.map((r, i) => {
                                        const fav = favourable(r.noiVariance, "higher");
                                        const tone = fav === 1 ? "text-favourable" : fav === -1 ? "text-unfavourable" : "";
                                        return (
                                            <TableRow
                                                key={r.code}
                                                className="cursor-pointer"
                                                tabIndex={0}
                                                role="link"
                                                aria-label={`Open the income statement for ${r.name}`}
                                                onClick={() => drillToProperty(r.code)}
                                                onKeyDown={(e) => {
                                                    if (e.key === "Enter" || e.key === " ") {
                                                        e.preventDefault();
                                                        drillToProperty(r.code);
                                                    }
                                                }}
                                            >
                                                <TableCell className="text-right text-dis-muted-text tabular-nums">{i + 1}</TableCell>
                                                <TableCell className="font-medium">{r.name}</TableCell>
                                                <TableCell className="text-right tabular-nums">{formatAmount(r.noi)}</TableCell>
                                                <TableCell className="text-right tabular-nums">{formatAmount(r.noiBudget)}</TableCell>
                                                <TableCell className={cn("text-right tabular-nums", tone)}>{formatAmount(r.noiVariance)}</TableCell>
                                                <TableCell className={cn("text-right tabular-nums", tone)}>{formatPercent(r.noiVariancePct)}</TableCell>
                                                <TableCell className="text-right tabular-nums">{formatPercent(r.noiMargin)}</TableCell>
                                                <TableCell>
                                                    <ChevronRight className="size-4 text-dis-muted-text" />
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </div>
            )}
        </div>
    );
}
