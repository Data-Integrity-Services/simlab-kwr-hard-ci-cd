import { useState } from "react";
import { Cell, Pie, PieChart } from "recharts";
import type { TenantRow } from "@/components/kw/arrears/data";
import { CardActions } from "@/components/kw/card-actions";
import { CardHeading } from "@/components/kw/card-heading";
import { ChartTip } from "@/components/kw/chart-tip";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ageParts, type AgePart } from "@/lib/kw/chart-data";
import { ANIMATION } from "@/lib/kw/chart-style";
import { TENANT_LABEL } from "@/lib/kw/constants";
import { exportTable, type ExportColumn } from "@/lib/kw/export";
import { formatAmount, formatMoneyShort } from "@/lib/kw/format";

const SHORT: Record<string, string> = { [TENANT_LABEL.current]: "Current", [TENANT_LABEL.former]: "Former" };
const tip = (p: AgePart) => ({ title: p.bucket, note: "past due", rows: [{ label: "Arrears", value: formatAmount(p.amount), colour: p.colour }] });
const COLUMNS: ExportColumn<Pick<AgePart, "bucket" | "amount">>[] = [{ label: "Days past due", value: (p) => p.bucket }, { label: "Arrears", kind: "amount", value: (p) => p.amount }];
const HELP = "Days past due at the selected month end. Yellow is up to 30 days; for the rest, darker is older. Choose current or former tenants to see their mix.";

/** Donut of arrears by days past due, for all, current or former tenants. Every amount and the total come from the model. */
export function ArrearsAgeChart({ tenants, allTenants, loading }: { tenants: TenantRow[]; allTenants: TenantRow | undefined; loading: boolean }) {
    const [chosen, setChosen] = useState<string | null>(null);
    if (loading || !allTenants) return <Skeleton className="min-h-80 flex-1 rounded-xl bg-white" />;
    const groups = [allTenants, ...tenants];
    const group = groups.find((g) => g.name === chosen) ?? allTenants;
    const parts = ageParts(group.values);
    const drawn = parts.filter((p) => (p.amount ?? 0) > 0);
    const tableData = () => exportTable(COLUMNS, [...parts, { bucket: "Total arrears", amount: group.values.TotalArrears }]);
    const chartBody = (
        <>
            <div className="relative size-60">
                <ChartContainer config={{}} role="figure" aria-label={`Arrears by age, ${group.name}`} className="aspect-auto size-full [&_g]:outline-none">
                    <PieChart>
                        <ChartTooltip content={<ChartTip build={tip} />} wrapperStyle={{ zIndex: 1 }} />
                        <Pie data={drawn} dataKey="amount" nameKey="bucket" innerRadius={74} outerRadius={112} startAngle={90} endAngle={-270} cornerRadius={4} stroke="#ffffff" strokeWidth={2} {...ANIMATION}>
                            {drawn.map((p) => (
                                <Cell key={p.bucket} fill={p.colour} />
                            ))}
                        </Pie>
                    </PieChart>
                </ChartContainer>
                <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
                    <p className="font-numeric text-2xl font-bold text-foreground">{formatMoneyShort(group.values.TotalArrears)}</p>
                    <p className="text-xs text-dis-muted-text">{group.name}</p>
                </div>
            </div>
            <ul className="grid gap-2.5 text-sm">
                {parts.map((p) => (
                    <li key={p.bucket} className="flex items-center gap-2">
                        <span className="size-3 rounded-[3px]" style={{ background: p.colour }} />
                        <span className="w-24 text-dis-muted-text">{p.bucket}</span>
                        <span className="w-24 text-right font-medium tabular-nums">{formatAmount(p.amount)}</span>
                    </li>
                ))}
            </ul>
        </>
    );
    return (
        <Card className="min-h-80 flex-1 gap-3 py-4 shadow-none">
            <CardHeader className="flex flex-wrap items-center justify-between gap-2 px-4">
                <CardHeading title="Arrears by age" help={HELP} />
                <div className="flex items-center gap-2">
                    <Tabs value={group.name} onValueChange={setChosen}>
                        <TabsList aria-label="Tenants">
                            {groups.map((g) => (
                                <TabsTrigger key={g.name} value={g.name}>
                                    {SHORT[g.name] ?? "All"}
                                </TabsTrigger>
                            ))}
                        </TabsList>
                    </Tabs>
                    <CardActions
                        title={`Arrears by age, ${group.name}`}
                        help={HELP}
                        kind="chart"
                        data={tableData}
                        preview={<div className="flex flex-1 flex-wrap items-center justify-center gap-x-8 gap-y-4 overflow-auto">{chartBody}</div>}
                    />
                </div>
            </CardHeader>
            <CardContent className="flex flex-1 flex-wrap items-center justify-center gap-x-8 gap-y-4 px-4">
                {chartBody}
            </CardContent>
        </Card>
    );
}
