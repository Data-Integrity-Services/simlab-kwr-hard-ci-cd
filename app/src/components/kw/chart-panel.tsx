import type { ReactElement } from "react";
import { CardHeading } from "@/components/kw/card-heading";
import { ExportMenu } from "@/components/kw/export-menu";
import { Card, CardAction, CardContent, CardHeader } from "@/components/ui/card";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import type { ExportTable } from "@/lib/kw/export";

export interface LegendItem {
    label: string;
    colour: string;
    /** dashed = comparison line, shade = background (preliminary months). */
    mark?: "dashed" | "shade";
}

function Legend({ items }: { items: LegendItem[] }) {
    return (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 px-4 text-xs text-dis-muted-text">
            {items.map(({ label, colour, mark }) => (
                <li key={label} className="flex items-center gap-1.5">
                    {mark === "dashed" ? (
                        <span className="w-4 border-t-2 border-dashed" style={{ borderColor: colour }} />
                    ) : (
                        <span className="size-2.5 rounded-[3px]" style={{ background: colour, opacity: mark === "shade" ? 0.3 : 1 }} />
                    )}
                    {label}
                </li>
            ))}
        </ul>
    );
}

/** Card for a shadcn (Recharts) chart: title with (i), legend, then the chart in the space that is left. */
export function ChartPanel({
    title,
    help,
    loading = false,
    message,
    minHeight,
    config = {},
    data,
    legend,
    className,
    children,
}: {
    title: string;
    /** Shown in the (i) next to the title. */
    help?: string;
    loading?: boolean;
    /** Shown in place of the chart. */
    message?: string;
    minHeight: number;
    config?: ChartConfig;
    /** What the chart shows, for the Export menu. */
    data: () => ExportTable;
    /** Leave out for a single series. */
    legend?: LegendItem[];
    className?: string;
    children: ReactElement;
}) {
    if (loading) return <Skeleton className={`rounded-xl bg-white ${className ?? ""}`} style={{ minHeight }} />;
    return (
        <Card className={`min-w-0 gap-2 py-4 shadow-none ${className ?? ""}`} style={{ minHeight }}>
            <CardHeader className="px-4">
                <CardHeading title={title} help={help} />
                {!message && (
                    <CardAction>
                        <ExportMenu title={title} data={data} />
                    </CardAction>
                )}
            </CardHeader>
            {legend && !message && <Legend items={legend} />}
            <CardContent className="relative flex-1 px-4">
                {message ? (
                    <p className="text-sm text-dis-muted-text">{message}</p>
                ) : (
                    <ChartContainer config={config} role="figure" aria-label={title} className="absolute inset-x-4 inset-y-0 aspect-auto [&_g]:outline-none">
                        {children}
                    </ChartContainer>
                )}
            </CardContent>
        </Card>
    );
}
