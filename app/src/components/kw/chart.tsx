import type { ComponentProps } from "react";
import { VegaVisual, useCssTheme } from "@microsoft/fabric-visuals";
import { CardHeading } from "@/components/kw/card-heading";
import { Card, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

type VegaProps = ComponentProps<typeof VegaVisual>;

/** A titled chart card in the app theme. It fills its flex or grid cell and is never lower than `minHeight`. */
export function ChartCard({
    title,
    help,
    loading = false,
    minHeight,
    ...chart
}: { title: string; help?: string; loading?: boolean; minHeight: number } & Pick<VegaProps, "spec" | "data" | "selectableFields" | "onInteraction" | "capabilities">) {
    const theme = useCssTheme();
    return (
        <div className="relative min-w-0 flex-1" style={{ minHeight }}>
            {/* absolute: the chart follows the cell's size and never pushes it larger */}
            <div className="absolute inset-0">
                {loading ? (
                    <Skeleton className="h-full rounded-xl bg-white" />
                ) : (
                    <Card className="h-full gap-0 overflow-hidden pt-4 pb-0 shadow-none">
                        <CardHeader className="px-4">
                            <CardHeading title={title} help={help} />
                        </CardHeader>
                        <div className="min-h-0 flex-1 [&>*]:border-0!">
                            <VegaVisual theme={theme} style={{ height: "100%", border: "none", boxShadow: "none" }} {...chart} />
                        </div>
                    </Card>
                )}
            </div>
        </div>
    );
}
