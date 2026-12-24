import type { ReactNode } from "react";
import { InfoTip } from "@/components/kw/info-tip";
import { Badge } from "@/components/ui/badge";
import { useFilters } from "@/lib/kw/filters";

/** Page title with its "how to read" text in an (i) tooltip, and a Preliminary badge. Scope and period are in the filter bar. */
export function PageHeader({ title, help, children }: { title: string; help: string; children?: ReactNode }) {
    const { filters, reportingMonth } = useFilters();
    const preliminary = !!(filters.month && reportingMonth && filters.month > reportingMonth);
    return (
        <header className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
                <h1 className="text-2xl font-semibold text-dis-navy">{title}</h1>
                <InfoTip label={`How to read: ${title}`} text={help} />
            </div>
            <div className="flex items-center gap-2">
                {preliminary && (
                    <Badge className="bg-env-dev text-white" title="This month is after the reporting month (BR-11)">
                        Preliminary
                    </Badge>
                )}
                {children}
            </div>
        </header>
    );
}
