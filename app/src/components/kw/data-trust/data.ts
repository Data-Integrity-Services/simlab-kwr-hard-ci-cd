import { useMemo } from "react";
import { useKwQuery } from "@/hooks/use-kw-query";
import { r8IncidentsQuery, r8IssuesQuery, r8PortfoliosQuery } from "@/lib/kw/dax";
import { useFilters } from "@/lib/kw/filters";
import { readIncidents, readIssues, readTrust } from "@/lib/kw/trust";

/** R-8 data: status per portfolio, rules not passed and open incidents; each block loads and fails on its own. */
export function useDataTrust() {
    const { filters } = useFilters();
    const portfoliosQ = useKwQuery(r8PortfoliosQuery(filters));
    const issuesQ = useKwQuery(r8IssuesQuery(filters));
    const incidentsQ = useKwQuery(r8IncidentsQuery(filters));
    const portfolios = useMemo(() => readTrust(portfoliosQ.table), [portfoliosQ.table]);
    const issues = useMemo(() => readIssues(issuesQ.table), [issuesQ.table]);
    const incidents = useMemo(() => readIncidents(incidentsQ.table), [incidentsQ.table]);
    return {
        portfolios: { rows: portfolios, isLoading: portfoliosQ.isLoading, error: portfoliosQ.error },
        issues: { rows: issues, isLoading: issuesQ.isLoading, error: issuesQ.error },
        incidents: { rows: incidents, isLoading: incidentsQ.isLoading, error: incidentsQ.error },
        snapshotAt: portfolios.map((r) => r.snapshotAt).find(Boolean) ?? null,
    };
}

export interface Block<T> {
    rows: T[];
    isLoading: boolean;
    error: string | undefined;
}
