import { useContext } from "react";
import { AppShell } from "@/components/kw/app-shell";
import { AskHost } from "@/components/kw/ask-host";
import { ErrorCard } from "@/components/kw/error-card";
import { FilterBar } from "@/components/kw/filter-bar";
import { MessageCard } from "@/components/kw/message-card";
import { PageBody } from "@/components/kw/page-body";
import { AuthContext } from "@/hooks/auth.context";
import { FiltersProvider, useFilters } from "@/lib/kw/filters";
import { IncomeStatement } from "@/pages/income-statement";
import { applyBrand } from "@/lib/kw/brand";
import { PortfolioDashboard } from "@/pages/portfolio-dashboard";
import { PropertyComparison } from "@/pages/property-comparison";
import { Trend } from "@/pages/trend";
import { Occupancy } from "@/pages/occupancy";
import { Leasing } from "@/pages/leasing";
import { Arrears } from "@/pages/arrears";
import { DataTrust } from "@/pages/data-trust";
import { VacancyOutlook } from "@/pages/vacancy-outlook";
import { dataAgentOn } from "@/lib/kw/env";
import { Ask } from "@/pages/ask";

applyBrand();

/** KW Portfolio app: shared filters + pages R-1 to R-8 (app_plan.md) and Vacancy outlook (IMP-33). */
function App() {
    return (
        <FiltersProvider>
            <AppShell>
                <FilterBar />
                <Page />
                {dataAgentOn && <AskHost />}
            </AppShell>
        </FiltersProvider>
    );
}

/** For a signed-in user without rights: says which account it is, because it may be the wrong one. */
function NoAccess() {
    const email = useContext(AuthContext)?.session?.user?.email;
    return (
        <MessageCard>
            You do not have permission to see this data. {email && `You are signed in as ${email}. `}Ask the app owner for access.
        </MessageCard>
    );
}

function Page() {
    const { page, listsError, noAccess, noReportingMonth, reportingMonthFailed, filters } = useFilters();
    if (noAccess) {
        return (
            <PageBody>
                <NoAccess />
            </PageBody>
        );
    }
    if (reportingMonthFailed && filters.month === null && page !== "R1" && page !== "R8" && page !== "ASK") {
        return (
            <PageBody>
                <ErrorCard what="The reporting month" message={listsError ?? ""} />
            </PageBody>
        );
    }
    return (
        <>
            {listsError && (
                <div className="mx-6 mt-4">
                    <ErrorCard what="Filter lists" message={listsError} />
                </div>
            )}
            {noReportingMonth && filters.month === null && page !== "R8" && page !== "ASK" ? (
                <PageBody>
                    <MessageCard>No data for this selection.</MessageCard>
                </PageBody>
            ) : (
                <>
                    {page === "R1" && <PortfolioDashboard />}
                    {page === "R2" && <IncomeStatement />}
                    {page === "R3" && <PropertyComparison />}
                    {page === "R4" && <Trend />}
                    {page === "R5" && <Occupancy />}
                    {page === "R6" && <Leasing />}
                    {page === "R7" && <Arrears />}
                    {page === "R8" && <DataTrust />}
                    {page === "VO" && <VacancyOutlook />}
                    {dataAgentOn && page === "ASK" && <Ask />}
                </>
            )}
        </>
    );
}

export default App;
