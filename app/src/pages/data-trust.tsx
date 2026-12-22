import { useDataTrust } from "@/components/kw/data-trust/data";
import { PortfolioCards } from "@/components/kw/data-trust/portfolio-cards";
import { SnapshotBadge } from "@/components/kw/data-trust/snapshot-badge";
import { IncidentsTable, IssuesTable } from "@/components/kw/data-trust/tables";
import { PageHeader } from "@/components/kw/page-header";
import { PAGE_TITLE, TRUST_RULE_HELP } from "@/lib/kw/constants";

/** R-8 Data trust: can today's numbers be trusted, per portfolio (T1/T2, model v5). */
export function DataTrust() {
    const { portfolios, issues, incidents, snapshotAt } = useDataTrust();
    return (
        <div className="flex flex-col gap-4 p-6">
            <PageHeader
                title={PAGE_TITLE.R8}
                period={false}
                help={`Whether each portfolio's numbers can be trusted right now. ${TRUST_RULE_HELP} Times are shown in your time zone.`}
            >
                <SnapshotBadge at={snapshotAt} />
            </PageHeader>
            <PortfolioCards {...portfolios} />
            <IssuesTable {...issues} />
            <IncidentsTable {...incidents} />
        </div>
    );
}
