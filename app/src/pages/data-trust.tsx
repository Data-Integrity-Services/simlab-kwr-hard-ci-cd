import { useMemo, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorCard } from "@/components/kw/error-card";
import { PageHeader } from "@/components/kw/page-header";
import { SimpleTable, type Column } from "@/components/kw/simple-table";
import { useKwQuery } from "@/hooks/use-kw-query";
import { r8IncidentsQuery, r8IssuesQuery, r8PortfoliosQuery } from "@/lib/kw/dax";
import { useFilters } from "@/lib/kw/filters";
import { formatAmount, formatMonth } from "@/lib/kw/format";
import {
    EFFECT_TONE,
    STATUS_TONE,
    formatAge,
    formatUtcDateTime,
    readIncidents,
    readIssues,
    readTrust,
    type IncidentRow,
    type IssueRow,
    type TrustRow,
} from "@/lib/kw/trust";
import { cn } from "@/lib/utils";

const RULE_HELP =
    "Red: latest load failed, no successful load for over 50 h, data quality Failed, or an open incident. " +
    "Amber: data-quality warning, Gold older than Silver, or no successful load for over 26 h. Green: none of these.";

const monthOf = (iso: string | null) => (iso ? formatMonth(`${iso.slice(0, 7)}-01`) : "—");

function Fact({ label, children, tone }: { label: string; children: ReactNode; tone?: string }) {
    return (
        <div className="flex justify-between gap-3 border-b border-dis-border py-1.5 text-sm last:border-0">
            <dt className="text-dis-muted-text">{label}</dt>
            <dd className={cn("text-right font-medium tabular-nums", tone)}>{children}</dd>
        </div>
    );
}

function dqTone(s: string | null) {
    return s === "Failed" ? "text-unfavourable" : s === "Warning" ? "text-caution" : undefined;
}

function PortfolioCard({ row, month }: { row: TrustRow; month: string | null }) {
    return (
        <Card className="gap-2 py-4" aria-label={`${row.name}: ${row.status ?? "no status"}`}>
            <CardHeader className="flex flex-row items-start justify-between gap-2 px-4">
                <div>
                    <CardTitle className="text-base text-dis-navy">{row.name}</CardTitle>
                    <p className="text-xs text-dis-muted-text">Portfolio {row.code}</p>
                </div>
                {row.status ? <Badge className={cn("text-sm", STATUS_TONE[row.status])}>{row.status}</Badge> : <Badge variant="outline">No snapshot</Badge>}
            </CardHeader>
            <CardContent className="px-4">
                <p className={cn("mb-2 min-h-5 text-sm", row.status === "Green" ? "text-favourable" : "text-dis-navy")}>
                    {row.status === "Green" ? "All checks passed." : row.reasons || "—"}
                </p>
                <dl>
                    <Fact label="Last successful load" tone={row.loadAgeHours !== null && row.loadAgeHours > 26 ? "text-caution" : undefined}>
                        {formatUtcDateTime(row.lastLoad)} <span className="font-normal text-dis-muted-text">({formatAge(row.loadAgeHours)})</span>
                    </Fact>
                    <Fact label="Latest load status" tone={row.lastLoadStatus?.toLowerCase().includes("failed") ? "text-unfavourable" : undefined}>
                        {row.lastLoadStatus ?? "—"}
                    </Fact>
                    <Fact label="Gold refreshed" tone={row.goldOlder ? "text-caution" : undefined}>
                        {formatUtcDateTime(row.goldRefreshedAt)}
                        {row.goldOlder && <span className="block text-xs font-normal">older than the last Silver load</span>}
                    </Fact>
                    <Fact label="Last closed period">
                        {monthOf(row.lastClosed)}
                        {row.notClosed > 0 && (
                            <span className="block text-xs font-normal text-dis-muted-text">
                                {row.notClosed} {row.notClosed === 1 ? "property has" : "properties have"} already closed a later month
                            </span>
                        )}
                    </Fact>
                    <Fact label="Data quality (Silver / Gold)">
                        <span className={dqTone(row.silverDQ)}>{row.silverDQ ?? "—"}</span> / <span className={dqTone(row.goldDQ)}>{row.goldDQ ?? "—"}</span>
                        {row.dqInfo > 0 && <span className="block text-xs font-normal text-dis-muted-text">+ {row.dqInfo} for information</span>}
                    </Fact>
                    <Fact label={`Unmapped amount${month ? ` (${formatMonth(month)})` : ""}`} tone={row.unmappedMTD ? "text-unfavourable" : undefined}>
                        {formatAmount(row.unmappedMTD ?? 0)}
                    </Fact>
                    <Fact label="Open incidents" tone={row.openIncidents > 0 ? "text-unfavourable" : undefined}>
                        {row.openIncidents}
                    </Fact>
                </dl>
            </CardContent>
        </Card>
    );
}

const ISSUE_COLUMNS: Column<IssueRow>[] = [
    {
        key: "effect",
        label: "Effect",
        render: (r) => (
            <Badge variant="outline" className={EFFECT_TONE[r.effect]} title={r.effect === "Info" ? "Shown for information; does not change the status" : undefined}>
                {r.effect === "Info" ? "info" : r.effect}
            </Badge>
        ),
    },
    { key: "portfolio", label: "Portfolio", render: (r) => r.portfolio },
    { key: "rule", label: "Rule", render: (r) => r.rule },
    { key: "check", label: "Check", render: (r) => r.check.replace(/_/g, " ") },
    { key: "entity", label: "Table", render: (r) => r.entity },
    { key: "layer", label: "Layer", render: (r) => r.layer },
    { key: "failed", label: "Rows failed", numeric: true, render: (r) => (r.failedRows === null ? "—" : r.failedRows.toLocaleString("en-US")) },
    { key: "checked", label: "Rows checked", numeric: true, render: (r) => (r.checkedRows === null ? "—" : r.checkedRows.toLocaleString("en-US")) },
    { key: "message", label: "Message", render: (r) => r.message || (r.rule === "GD-06" ? "Out-of-band leases, left out of trade-out (BR-18)" : "—") },
];

const INCIDENT_COLUMNS: Column<IncidentRow>[] = [
    { key: "id", label: "Incident", render: (r) => r.id },
    { key: "portfolio", label: "Portfolio", render: (r) => r.portfolio },
    { key: "opened", label: "Opened", render: (r) => (r.opened ? r.opened.slice(0, 10) : "—") },
    { key: "title", label: "Title", render: (r) => r.title },
    { key: "status", label: "Status", render: (r) => r.status },
];

/** R-8 Data trust: can today's numbers be trusted, per portfolio (T1/T2, model v5). */
export function DataTrust() {
    const { filters } = useFilters();
    const portfoliosQ = useKwQuery(r8PortfoliosQuery(filters));
    const issuesQ = useKwQuery(r8IssuesQuery(filters));
    const incidentsQ = useKwQuery(r8IncidentsQuery(filters));
    const rows = useMemo(() => readTrust(portfoliosQ.table), [portfoliosQ.table]);
    const issues = useMemo(() => readIssues(issuesQ.table), [issuesQ.table]);
    const incidents = useMemo(() => readIncidents(incidentsQ.table), [incidentsQ.table]);
    const snapshot = rows.map((r) => r.snapshotAt).find(Boolean) ?? null;

    return (
        <div className="flex flex-col gap-4 p-6">
            <PageHeader
                title="Data trust"
                period={false}
                help={`Whether each portfolio's numbers can be trusted right now. ${RULE_HELP} Times are shown in your time zone.`}
            >
                {snapshot && (
                    <Badge variant="outline" title="When log.usp_trust_snapshot last ran; load age is worked out when this page loads">
                        Snapshot {formatUtcDateTime(snapshot)}
                    </Badge>
                )}
            </PageHeader>

            {portfoliosQ.error && <ErrorCard what="Portfolio status" message={portfoliosQ.error} />}
            <section className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3" aria-label="Status per portfolio">
                {portfoliosQ.isLoading
                    ? Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-80 rounded-xl bg-white" />)
                    : rows.map((r) => <PortfolioCard key={r.code} row={r} month={filters.month} />)}
                {!portfoliosQ.isLoading && !portfoliosQ.error && rows.length === 0 && (
                    <p className="text-sm text-dis-muted-text">No portfolio status yet: the trust snapshot has not run.</p>
                )}
            </section>

            {issuesQ.error ? (
                <ErrorCard what="Data-quality rules" message={issuesQ.error} />
            ) : issuesQ.isLoading ? (
                <Skeleton className="h-48 rounded-xl bg-white" />
            ) : issues.length === 0 ? (
                <Card className="py-4">
                    <CardContent className="px-4 text-sm">
                        <span className="font-semibold text-dis-navy">Data-quality rules</span>
                        <span className="ml-2 text-favourable">All rules passed in the latest checks.</span>
                    </CardContent>
                </Card>
            ) : (
                <SimpleTable
                    title="Data-quality rules not passed"
                    subtitle="Latest Silver and Gold checks. Rules marked info are shown but do not change the status (GD-06, BR-18)."
                    columns={ISSUE_COLUMNS}
                    rows={issues}
                    rowKey={(r) => `${r.portfolio}-${r.layer}-${r.rule}`}
                />
            )}

            {incidentsQ.error ? (
                <ErrorCard what="Incidents" message={incidentsQ.error} />
            ) : incidentsQ.isLoading ? (
                <Skeleton className="h-24 rounded-xl bg-white" />
            ) : incidents.length === 0 ? (
                <Card className="py-4">
                    <CardContent className="px-4 text-sm">
                        <span className="font-semibold text-dis-navy">Open incidents</span>
                        <span className="ml-2 text-dis-muted-text">No open incidents.</span>
                    </CardContent>
                </Card>
            ) : (
                <SimpleTable title="Open incidents" subtitle="Any open incident makes its portfolio Red." columns={INCIDENT_COLUMNS} rows={incidents} rowKey={(r) => r.id} />
            )}
        </div>
    );
}
