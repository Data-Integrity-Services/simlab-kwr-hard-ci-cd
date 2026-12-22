import type { ReactElement } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";

/** Card for a shadcn (Recharts) chart, with the same title style and sizing as ChartCard. */
export function ChartPanel({
    title,
    subtitle,
    loading = false,
    message,
    minHeight,
    config,
    className,
    children,
}: {
    title: string;
    subtitle?: string;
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
            <CardHeader className="gap-1 px-4">
                <CardTitle className="text-400 leading-400">{title}</CardTitle>
                {subtitle && <p className="text-300 leading-300 text-dis-muted-text">{subtitle}</p>}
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
