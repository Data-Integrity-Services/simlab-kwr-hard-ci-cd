import type { ReactElement } from "react";
import { CardHeading } from "@/components/kw/card-heading";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";

/** Card for a shadcn (Recharts) chart, with the same title style and sizing as ChartCard. */
export function ChartPanel({
    title,
    help,
    loading = false,
    message,
    minHeight,
    config,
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
    config: ChartConfig;
    className?: string;
    children: ReactElement;
}) {
    if (loading) return <Skeleton className={`rounded-xl bg-white ${className ?? ""}`} style={{ minHeight }} />;
    return (
        <Card className={`min-w-0 gap-2 py-4 shadow-none ${className ?? ""}`} style={{ minHeight }}>
            <CardHeader className="px-4">
                <CardHeading title={title} help={help} />
            </CardHeader>
            <CardContent className="relative flex-1 px-4">
                {message ? (
                    <p className="text-sm text-dis-muted-text">{message}</p>
                ) : (
                    <ChartContainer config={config} className="absolute inset-x-4 inset-y-0 aspect-auto">
                        {children}
                    </ChartContainer>
                )}
            </CardContent>
        </Card>
    );
}
