import type { Block } from "@/components/kw/data-trust/data";
import { ErrorCard } from "@/components/kw/error-card";
import { SimpleTable, type Column } from "@/components/kw/simple-table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EFFECT_TONE } from "@/lib/kw/constants";
import type { IncidentRow, IssueRow } from "@/lib/kw/trust";
import { cn } from "@/lib/utils";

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

/** A block without rows: its name and one line of text. */
function EmptyBlock({ title, text, good = false }: { title: string; text: string; good?: boolean }) {
    return (
        <Card className="py-4">
            <CardContent className="px-4 text-sm">
                <span className="font-semibold text-dis-navy">{title}</span>
                <span className={cn("ml-2", good ? "text-favourable" : "text-dis-muted-text")}>{text}</span>
            </CardContent>
        </Card>
    );
}

export function IssuesTable({ rows, isLoading, error }: Block<IssueRow>) {
    if (error) return <ErrorCard what="Data-quality rules" message={error} />;
    if (isLoading) return <Skeleton className="h-48 rounded-xl bg-white" />;
    if (rows.length === 0) return <EmptyBlock title="Data-quality rules" text="All rules passed in the latest checks." good />;
    return (
        <SimpleTable
            title="Data-quality rules not passed"
            subtitle="Latest Silver and Gold checks. Rules marked info are shown but do not change the status (GD-06, BR-18)."
            columns={ISSUE_COLUMNS}
            rows={rows}
            rowKey={(r) => `${r.portfolio}-${r.layer}-${r.rule}`}
        />
    );
}

export function IncidentsTable({ rows, isLoading, error }: Block<IncidentRow>) {
    if (error) return <ErrorCard what="Incidents" message={error} />;
    if (isLoading) return <Skeleton className="h-24 rounded-xl bg-white" />;
    if (rows.length === 0) return <EmptyBlock title="Open incidents" text="No open incidents." />;
    return <SimpleTable title="Open incidents" subtitle="Any open incident makes its portfolio Red." columns={INCIDENT_COLUMNS} rows={rows} rowKey={(r) => r.id} />;
}
