import { useDashboard } from "@/components/kw/dashboard/data";
import { DashboardKpiCards } from "@/components/kw/dashboard/kpi-cards";
import { DashboardTrendChart } from "@/components/kw/dashboard/trend-chart";
import { ErrorCard } from "@/components/kw/error-card";
import { PageBody } from "@/components/kw/page-body";
import { PageHeader } from "@/components/kw/page-header";
import { UnmappedBadge } from "@/components/kw/unmapped-badge";
import { PAGE_TITLE } from "@/lib/kw/constants";

/** R-1 Portfolio dashboard (app_plan.md section 6). */
export function PortfolioDashboard() {
    const { kpis, trend, isLoading, error } = useDashboard();
    return (
        <PageBody>
            <PageHeader
                title={PAGE_TITLE.R1}
                help="Each card shows the actual for the period and its change against budget; green is favourable, red is unfavourable."
            >
                <UnmappedBadge amount={kpis?.unmapped} title="Actuals on unmapped accounts" />
            </PageHeader>
            {error ? (
                <ErrorCard message={error} />
            ) : (
                <>
                    <DashboardKpiCards kpis={kpis} trend={trend} />
                    <DashboardTrendChart trend={trend} loading={isLoading} />
                </>
            )}
        </PageBody>
    );
}
