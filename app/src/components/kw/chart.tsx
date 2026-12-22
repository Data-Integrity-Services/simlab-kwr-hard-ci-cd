import type { ComponentProps } from "react";
import { VegaVisual, useCssTheme } from "@microsoft/fabric-visuals";
import { Skeleton } from "@/components/ui/skeleton";

type VegaProps = ComponentProps<typeof VegaVisual>;

/** A titled chart card in the app theme. It fills its flex or grid cell and is never lower than `minHeight`. */
export function ChartCard({
    title,
    subtitle,
    loading = false,
    minHeight,
    ...chart
}: { title: string; subtitle?: string; loading?: boolean; minHeight: number } & Pick<VegaProps, "spec" | "data" | "selectableFields" | "onInteraction" | "capabilities">) {
    const theme = useCssTheme();
    return (
        <div className="relative min-w-0 flex-1" style={{ minHeight }}>
            {/* absolute: the chart follows the cell's size and never pushes it larger */}
            <div className="absolute inset-0">
                {loading ? (
                    <Skeleton className="h-full rounded-xl bg-white" />
                ) : (
                    <VegaVisual header={{ title, subtitle }} theme={theme} style={{ height: "100%" }} {...chart} />
                )}
            </div>
        </div>
    );
}
