import { useDashboard } from "@/components/kw/dashboard/data";
import { DashboardKpiCards } from "@/components/kw/dashboard/kpi-cards";
import { DashboardTrendChart } from "@/components/kw/dashboard/trend-chart";
import { ErrorCard } from "@/components/kw/error-card";
import { UnmappedBadge } from "@/components/kw/unmapped-badge";
import { Badge } from "@/components/ui/badge";
import { useScopeLabel } from "@/hooks/use-scope-label";
import { PAGE_TITLE } from "@/lib/kw/constants";

/** R-1 Portfolio dashboard (app_plan.md section 6). */
export function PortfolioDashboard() {
    const scope = useScopeLabel();
    const { kpis, trend, periodLabel, isLoading, error } = useDashboard();
    return (
        <div className="flex flex-col gap-5 p-6">
            <header className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-semibold text-dis-navy">{PAGE_TITLE.R1}</h1>
                    <p className="text-sm text-dis-muted-text">
                        {scope} · {periodLabel}. How to read: each card shows the actual for the period and its change
                        against budget; green is favourable, red is unfavourable.
                    </p>
                </div>
                <div className="flex gap-2">
                    {kpis?.periodStatus === "Preliminary" && <Badge className="bg-env-dev text-white">Preliminary</Badge>}
                    <UnmappedBadge amount={kpis?.unmapped} title="Actuals on unmapped accounts" />
                </div>
            </header>
            {error && <ErrorCard message={error} />}
            <DashboardKpiCards kpis={kpis} trend={trend} periodLabel={periodLabel} />
            <DashboardTrendChart trend={trend} loading={isLoading} />
        </div>
    );
}
