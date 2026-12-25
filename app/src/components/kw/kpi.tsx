import { useRef, useState, type ReactNode } from "react";
import { MessageSquare } from "lucide-react";
import { AskDialog } from "@/components/kw/ask-dialog";
import { Gauge } from "@/components/kw/gauge";
import { InfoTip } from "@/components/kw/info-tip";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAskContext } from "@/hooks/use-ask-context";
import { dataAgentOn } from "@/lib/kw/env";
import { useFilters } from "@/lib/kw/filters";
import { cn } from "@/lib/utils";

interface KpiProps {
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
    /** Month fallback when filters.month is null. */
    fallbackMonth?: string | null;
    /** Variance/change summary for AI context. */
    detail?: string;
    /** Change lines under the value. */
    children?: ReactNode;
}

function KpiCardBody({ title, value, note, help, visual, gauge, children }: KpiProps) {
    return (
        <>
            <h2 className="flex items-start gap-1 text-[13px] leading-[18px] font-semibold text-dis-navy">
                <span className="min-w-0">{title}</span>
                {help && <InfoTip label={`About: ${title}`} text={help} small />}
            </h2>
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
        </>
    );
}

function KpiOverlayBody({ title, value, note, visual, gauge, children }: Pick<KpiProps, "title" | "value" | "note" | "visual" | "gauge" | "children">) {
    const details = (children || note) && (
        <div className="grid gap-1 text-sm text-dis-muted-text">
            {children}
            {note && <p>{note}</p>}
        </div>
    );
    if (gauge || !visual) {
        return (
            <div className="grid justify-items-center gap-3 py-4 text-center">
                {gauge ? (
                    <div className="w-full">
                        <Gauge value={gauge.value} label={title} large />
                    </div>
                ) : (
                    <p className={cn("font-numeric leading-none font-bold text-foreground", value.length > 9 ? "text-5xl" : "text-8xl")}>{value}</p>
                )}
                {details}
            </div>
        );
    }
    return (
        <div className="flex items-center gap-8 py-2">
            <div className="grid shrink-0 gap-3">
                <p className="font-numeric text-6xl leading-none font-bold text-foreground">{value}</p>
                {details}
            </div>
            <div className="h-44 min-w-0 flex-1">{visual}</div>
        </div>
    );
}

function KpiWithAsk(props: KpiProps) {
    const { title, value, period, note, help, visual, gauge, fallbackMonth, detail, children } = props;
    const { page } = useFilters();
    const [open, setOpen] = useState(false);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const context = useAskContext({
        kind: "kpi",
        metric: title,
        value,
        subtext: detail ?? note,
        help,
        period,
        fallbackMonth,
    });

    if (page === "R8") {
        return (
            <Card className="h-full min-h-36 min-w-0 gap-1 px-3 py-3 shadow-none" data-kpi={title}>
                <KpiCardBody {...props} />
            </Card>
        );
    }

    return (
        <>
            <Card className="h-full min-h-36 min-w-0 gap-1 px-3 py-3 shadow-none" data-kpi={title}>
                <KpiCardBody {...props} />
                <div className="-mr-1.5 -mb-1 flex justify-end pt-1">
                    <button
                        ref={triggerRef}
                        type="button"
                        aria-label={`Ask AI: ${title}`}
                        aria-haspopup="dialog"
                        aria-expanded={open}
                        onClick={() => setOpen(true)}
                        className="flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-dis-muted-text transition-colors hover:bg-secondary hover:text-dis-navy focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                        <MessageSquare className="size-3.5" aria-hidden />
                        Ask AI
                    </button>
                </div>
            </Card>
            <AskDialog
                open={open}
                onOpenChange={setOpen}
                title={title}
                context={context}
                triggerRef={triggerRef}
                preview={
                    <KpiOverlayBody title={title} value={value} note={note} visual={visual} gauge={gauge}>
                        {children}
                    </KpiOverlayBody>
                }
            />
        </>
    );
}

/** A compact KPI card. `value` is formatted text. `period` (only for the AI) when it is not the period in the filter bar. */
export function Kpi(props: KpiProps) {
    if (!dataAgentOn) {
        return (
            <Card className="h-full min-h-36 min-w-0 gap-1 px-3 py-3 shadow-none" data-kpi={props.title}>
                <KpiCardBody {...props} />
            </Card>
        );
    }
    return <KpiWithAsk {...props} />;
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
