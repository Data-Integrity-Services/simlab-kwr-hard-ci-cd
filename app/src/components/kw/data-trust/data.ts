import { useMemo } from "react";
import { useKwQuery } from "@/hooks/use-kw-query";
import { r8IncidentsQuery, r8IssuesQuery, r8PortfoliosQuery } from "@/lib/kw/dax";
import { useFilters } from "@/lib/kw/filters";
import { readIncidents, readIssues, readTrust } from "@/lib/kw/trust";

/** R-8 data: status per portfolio, rules not passed and open incidents; each block loads and fails on its own. */
export function useDataTrust() {
    const { filters, reportingMonthLoading } = useFilters();
    // Wait for the reporting month, so nothing is asked twice; without one the status still shows.
    const on = filters.month !== null || !reportingMonthLoading;
    const portfoliosQ = useKwQuery(on ? r8PortfoliosQuery(filters) : null);
    const issuesQ = useKwQuery(on ? r8IssuesQuery(filters) : null);
    const incidentsQ = useKwQuery(on ? r8IncidentsQuery(filters) : null);
    const portfolios = useMemo(() => readTrust(portfoliosQ.table), [portfoliosQ.table]);
    const issues = useMemo(() => readIssues(issuesQ.table), [issuesQ.table]);
    const incidents = useMemo(() => readIncidents(incidentsQ.table), [incidentsQ.table]);
    return {
        portfolios: { rows: portfolios, isLoading: portfoliosQ.isLoading || !on, error: portfoliosQ.error },
        issues: { rows: issues, isLoading: issuesQ.isLoading || !on, error: issuesQ.error },
        incidents: { rows: incidents, isLoading: incidentsQ.isLoading || !on, error: incidentsQ.error },
        snapshotAt: portfolios.map((r) => r.snapshotAt).find(Boolean) ?? null,
    };
}

export interface Block<T> {
    rows: T[];
    isLoading: boolean;
    error: string | undefined;
}
