import { ErrorCard } from "@/components/kw/error-card";
import { BackToComparison } from "@/components/kw/income-statement/back-button";
import { useIncomeStatement } from "@/components/kw/income-statement/data";
import { StatementTable } from "@/components/kw/income-statement/statement-table";
import { PageHeader } from "@/components/kw/page-header";
import { UnmappedBadge } from "@/components/kw/unmapped-badge";
import { PAGE_TITLE } from "@/lib/kw/constants";

/** R-2 Income statement (kw_is tree), app_plan.md section 6. */
export function IncomeStatement() {
    const data = useIncomeStatement();
    return (
        <div className="flex flex-col gap-4 p-6">
            <BackToComparison />
            <PageHeader
                title={PAGE_TITLE.R2}
                help="Account lines of the KW income statement for the period. Click a line to see its accounts. Variance colours: green is favourable, red is unfavourable; below-the-line lines are not coloured (BR-10)."
            >
                <UnmappedBadge amount={data.noi?.unmapped} />
            </PageHeader>
            {data.error && <ErrorCard message={data.error} />}
            <StatementTable {...data} />
        </div>
    );
}
