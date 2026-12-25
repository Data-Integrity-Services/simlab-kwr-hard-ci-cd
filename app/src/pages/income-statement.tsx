import { ErrorCard } from "@/components/kw/error-card";
import { BackToComparison } from "@/components/kw/income-statement/back-button";
import { BudgetVarianceChart, LastYearChart, LikeForLikeNote } from "@/components/kw/income-statement/difference-charts";
import { useIncomeStatement } from "@/components/kw/income-statement/data";
import { NoiWaterfall } from "@/components/kw/income-statement/noi-waterfall";
import { StatementTable } from "@/components/kw/income-statement/statement-table";
import { PageBody } from "@/components/kw/page-body";
import { PageHeader } from "@/components/kw/page-header";
import { UnmappedBadge } from "@/components/kw/unmapped-badge";
import { UnlessFailed } from "@/components/kw/unless-failed";
import { PAGE_TITLE } from "@/lib/kw/constants";

/** R-2 Income statement (kw_is tree), app_plan.md section 6. */
export function IncomeStatement() {
    const data = useIncomeStatement();
    return (
        <PageBody>
            <BackToComparison />
            <PageHeader
                title={PAGE_TITLE.R2}
                help="Account lines of the KW income statement for the period, against budget and the same period last year. Green is favourable, red is unfavourable: more revenue or less expense is favourable. Below-the-line lines are not coloured and not in the charts (BR-10). Click a line in the table to see its accounts."
            >
                <UnmappedBadge amount={data.noi?.unmapped} />
            </PageHeader>
            {data.error && <ErrorCard message={data.error} />}
            <UnlessFailed error={data.error} what="The charts">
                <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 2xl:grid-cols-3">
                    <NoiWaterfall {...data} />
                    <BudgetVarianceChart {...data} />
                    <LastYearChart {...data} />
                </div>
                <LikeForLikeNote {...data} />
            </UnlessFailed>
            <StatementTable {...data} />
        </PageBody>
    );
}
