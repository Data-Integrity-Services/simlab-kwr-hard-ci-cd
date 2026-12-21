import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { useFilters } from "@/lib/kw/filters";
import { formatMonth } from "@/lib/kw/format";

/** Page title, the current scope and period, a Preliminary badge and a one-line "how to read". */
export function PageHeader({
    title,
    help,
    period = true,
    scopeOverride,
    children,
}: {
    title: string;
    help: string;
    /** false for pages that ignore the period tabs (R-4). */
    period?: boolean;
    /** Replaces the portfolio/property scope text (R-3 ignores the property filter). */
    scopeOverride?: string;
    children?: ReactNode;
}) {
    const { filters, portfolios, properties, reportingMonth } = useFilters();
    const scope =
        scopeOverride ??
        ((filters.property && properties.find((p) => p.value === filters.property)?.label) ||
            (filters.portfolio && portfolios.find((p) => p.value === filters.portfolio)?.label) ||
            "All portfolios");
    const when = filters.month ? `${period ? `${filters.period} to ` : "to "}${formatMonth(filters.month)}` : "";
    const preliminary = !!(filters.month && reportingMonth && filters.month > reportingMonth);
    return (
        <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
                <h1 className="text-2xl font-semibold text-dis-navy">{title}</h1>
                <p className="text-sm text-dis-muted-text">
                    {scope}
                    {when && ` · ${when}`}. {help}
                </p>
            </div>
            <div className="flex gap-2">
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
