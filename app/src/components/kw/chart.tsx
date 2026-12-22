import type { ComponentProps } from "react";
import { VegaVisual, useCssTheme } from "@microsoft/fabric-visuals";
import { Skeleton } from "@/components/ui/skeleton";

type VegaProps = ComponentProps<typeof VegaVisual>;

/** A titled chart card in the app theme, with a placeholder while its data loads. */
export function ChartCard({
    title,
    subtitle,
    loading = false,
    placeholder = "h-80",
    height,
    ...chart
}: { title: string; subtitle?: string; loading?: boolean; placeholder?: string; height: number } & Pick<VegaProps, "spec" | "data" | "selectableFields" | "onInteraction" | "capabilities">) {
    const theme = useCssTheme();
    if (loading) return <Skeleton className={`${placeholder} rounded-xl bg-white`} />;
    return <VegaVisual header={{ title, subtitle }} theme={theme} style={{ height }} {...chart} />;
}
