import type { ReactElement } from "react";
import { CardActions } from "@/components/kw/card-actions";
import { CardHeading } from "@/components/kw/card-heading";
import { Card, CardAction, CardContent, CardHeader } from "@/components/ui/card";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import type { ExportTable } from "@/lib/kw/export";
import { cn } from "@/lib/utils";

export interface LegendItem {
    label: string;
    colour: string;
    /** dashed = comparison line, shade = background (preliminary months). */
    mark?: "dashed" | "shade";
}

function Legend({ items, className }: { items: LegendItem[]; className?: string }) {
    return (
        <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-dis-muted-text", className)}>
            {items.map(({ label, colour, mark }) => (
                <li key={label} className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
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

/** Height of a card around its chart: title, legend and padding. */
const CARD_FRAME = 110;

/** The chart in the pop-up. A long one (a bar per property) keeps its height and scrolls. */
function ChartOverlayBody({
    legend,
    config,
    title,
    minHeight,
    children,
}: {
    legend?: LegendItem[];
    config: ChartConfig;
    title: string;
    minHeight: number;
    children: ReactElement;
}) {
    return (
        <>
            {legend && <Legend items={legend} className="px-0" />}
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                <div className="relative flex-1" style={{ minHeight: minHeight > 400 ? minHeight - CARD_FRAME : 0 }}>
                    <ChartContainer config={config} role="figure" aria-label={title} className="absolute inset-0 aspect-auto [&_g]:outline-none">
                        {children}
                    </ChartContainer>
                </div>
            </div>
        </>
    );
}

/** Card for a shadcn (Recharts) chart: title with (i), legend, then the chart in the space that is left. */
export function ChartPanel({
    title,
    help,
    period,
    ask,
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
    period?: string;
    ask?: boolean;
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
                        <CardActions
                            title={title}
                            help={help}
                            kind="chart"
                            data={data}
                            period={period}
                            ask={ask}
                            preview={
                                <ChartOverlayBody legend={legend} config={config} title={title} minHeight={minHeight}>
                                    {children}
                                </ChartOverlayBody>
                            }
                        />
                    </CardAction>
                )}
            </CardHeader>
            {legend && !message && <Legend items={legend} className="px-4" />}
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
