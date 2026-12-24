import type { ReactNode } from "react";
import { Gauge } from "@/components/kw/gauge";
import { InfoTip } from "@/components/kw/info-tip";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** A compact KPI card. `value` is formatted text. `period` only when it is not the period in the filter bar. */
export function Kpi({
    title,
    value,
    period,
    note,
    help,
    visual,
    gauge,
    children,
}: {
    title: string;
    value: string;
    period?: string;
    /** One small line under the value. */
    note?: string;
    /** Shown in the (i) next to the title. */
    help?: string;
    /** A small chart to the right of the value. */
    visual?: ReactNode;
    /** Shows the value inside a 0-100% gauge. */
    gauge?: { value: number | null | undefined };
    /** Change lines under the value. */
    children?: ReactNode;
}) {
    return (
        <Card className="h-full min-h-36 min-w-0 gap-1 px-3 py-3 shadow-none" data-kpi={title}>
            <h2 className="flex items-start gap-1 text-[13px] leading-[18px] font-semibold text-dis-navy">
                <span className="min-w-0">{title}</span>
                {help && <InfoTip label={`About: ${title}`} text={help} small />}
            </h2>
            {period && <p className="-mt-1 text-xs text-dis-muted-text">{period}</p>}
            {gauge ? (
                <Gauge value={gauge.value} label={title} />
            ) : (
                <div className="flex min-h-0 items-center gap-2">
                    <p className={cn("shrink-0 font-numeric leading-9 font-bold text-foreground", value.length > 9 ? "text-lg" : "text-[26px]")}>{value}</p>
                    {visual && <div className="h-11 min-w-0 flex-1">{visual}</div>}
                </div>
            )}
            <div className="mt-auto grid gap-0.5 text-[11px] leading-4 text-dis-muted-text">
                {children}
                {note && <p>{note}</p>}
            </div>
        </Card>
    );
}

const COLUMNS: Record<number, string> = { 3: "md:grid-cols-3", 4: "md:grid-cols-2 xl:grid-cols-4", 6: "md:grid-cols-3 xl:grid-cols-6" };

/** All cards of a page in one row from 1280 px. */
export function KpiRow({ loading, count, children }: { loading: boolean; count: 3 | 4 | 6; children: ReactNode }) {
    return (
        <section className={cn("grid grid-cols-1 gap-4 xl:gap-3 2xl:gap-4", COLUMNS[count])} aria-label="Key figures">
            {loading ? Array.from({ length: count }, (_, i) => <Skeleton key={i} className="h-36 rounded-xl bg-white" />) : children}
        </section>
    );
}
