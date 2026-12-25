import { useId } from "react";
import { Area, AreaChart, YAxis } from "recharts";
import { ChartContainer } from "@/components/ui/chart";
import { ANIMATION, AREA_OPACITY, LINE, fittedAxis } from "@/lib/kw/chart-style";
import { COLOURS } from "@/lib/kw/constants";

/** Small gradient area for a KPI card: the shape only, no axes. The values are in the chart below and in the tables. */
export function Sparkline({ values, label }: { values: (number | null)[]; label: string }) {
    const id = `spark${useId().replace(/:/g, "")}`;
    return (
        <ChartContainer config={{}} className="aspect-auto h-full w-full" role="img" aria-label={label}>
            <AreaChart data={values.map((value, i) => ({ i, value }))} margin={{ left: 2, right: 2, top: 3, bottom: 0 }}>
                <defs>
                    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={COLOURS.actual} stopOpacity={AREA_OPACITY.top} />
                        <stop offset="100%" stopColor={COLOURS.actual} stopOpacity={AREA_OPACITY.bottom} />
                    </linearGradient>
                </defs>
                <YAxis hide domain={fittedAxis(values).domain} />
                <Area dataKey="value" type="monotone" stroke={COLOURS.actual} fill={`url(#${id})`} {...LINE} {...ANIMATION} />
            </AreaChart>
        </ChartContainer>
    );
}
