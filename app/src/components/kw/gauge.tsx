import { PolarAngleAxis, RadialBar, RadialBarChart } from "recharts";
import { ChartContainer } from "@/components/ui/chart";
import { ANIMATION } from "@/lib/kw/chart-style";
import { COLOURS } from "@/lib/kw/constants";
import { formatPercent } from "@/lib/kw/format";
import { cn } from "@/lib/utils";

/** Half-circle gauge for a share, always on a scale of 0% to 100%, with the value in the middle. */
export function Gauge({ value, label, large = false }: { value: number | null | undefined; label: string; large?: boolean }) {
    const share = Math.min(1, Math.max(0, value ?? 0));
    return (
        <div className={cn("relative mx-auto", large ? "h-[164px] w-80" : "h-[82px] w-40")} role="img" aria-label={`${label}: ${formatPercent(value)}`}>
            <ChartContainer config={{}} className="aspect-auto size-full">
                <RadialBarChart
                    data={[{ share }]}
                    cx="50%"
                    cy="100%"
                    innerRadius={large ? 126 : 62}
                    outerRadius={large ? 156 : 78}
                    startAngle={180}
                    endAngle={0}
                    margin={{ left: 0, right: 0, top: 0, bottom: 2 }}
                >
                    <PolarAngleAxis type="number" domain={[0, 1]} tick={false} axisLine={false} />
                    <RadialBar dataKey="share" background cornerRadius={8} fill={COLOURS.actual} {...ANIMATION} />
                </RadialBarChart>
            </ChartContainer>
            <p className={cn("absolute inset-x-0 bottom-0 text-center font-numeric font-bold text-foreground", large ? "text-6xl leading-none" : "text-[26px] leading-8")}>
                {formatPercent(value)}
            </p>
        </div>
    );
}
