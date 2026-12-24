import { useDataTrust } from "@/components/kw/data-trust/data";
import { LoadAgeChart } from "@/components/kw/data-trust/load-age-chart";
import { PortfolioCards } from "@/components/kw/data-trust/portfolio-cards";
import { SnapshotBadge } from "@/components/kw/data-trust/snapshot-badge";
import { IncidentsTable, IssuesTable } from "@/components/kw/data-trust/tables";
import { PageBody } from "@/components/kw/page-body";
import { PageHeader } from "@/components/kw/page-header";
import { PAGE_TITLE, TRUST_RULE_HELP } from "@/lib/kw/constants";
import { APP_COMMIT, APP_VERSION } from "@/lib/kw/env";

/** R-8 Data trust: can today's numbers be trusted, per portfolio (T1/T2, model v5). */
export function DataTrust() {
    const { portfolios, issues, incidents, snapshotAt } = useDataTrust();
    return (
        <PageBody>
            <PageHeader
                title={PAGE_TITLE.R8}
                help={`Whether each portfolio's numbers can be trusted right now. ${TRUST_RULE_HELP} Times are shown in your time zone. App version ${APP_VERSION} (${APP_COMMIT}).`}
            >
                <SnapshotBadge at={snapshotAt} />
            </PageHeader>
            <PortfolioCards {...portfolios} />
            <LoadAgeChart {...portfolios} />
            <IssuesTable {...issues} />
            <IncidentsTable {...incidents} />
        </PageBody>
    );
}
