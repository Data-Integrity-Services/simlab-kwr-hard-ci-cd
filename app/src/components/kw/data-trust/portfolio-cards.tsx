import type { ReactNode } from "react";
import type { Block } from "@/components/kw/data-trust/data";
import { ErrorCard } from "@/components/kw/error-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { LOAD_AGE_AMBER, STATUS_TONE } from "@/lib/kw/constants";
import { useFilters } from "@/lib/kw/filters";
import { formatAmount, formatMonth } from "@/lib/kw/format";
import { formatAge, formatUtcDateTime, type TrustRow } from "@/lib/kw/trust";
import { cn } from "@/lib/utils";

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
                    <Fact label="Last successful load" tone={row.loadAgeHours !== null && row.loadAgeHours > LOAD_AGE_AMBER ? "text-caution" : undefined}>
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
                                {row.notClosed} {row.notClosed === 1 ? "property has" : "properties have"} not closed the latest month yet
                            </span>
                        )}
                    </Fact>
                    <Fact label="Data quality (Silver / Gold)">
                        <span className={dqTone(row.silverDQ)}>{row.silverDQ ?? "—"}</span> / <span className={dqTone(row.goldDQ)}>{row.goldDQ ?? "—"}</span>
                        {row.dqInfo > 0 && <span className="block text-xs font-normal text-dis-muted-text">+ {row.dqInfo} for information</span>}
                    </Fact>
                    <Fact label={`Unmapped amount${month ? ` (${formatMonth(month)})` : ""}`} tone={Math.abs(row.unmappedMTD ?? 0) >= 0.005 ? "text-unfavourable" : undefined}>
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

/** One card per portfolio: status, reasons and the facts behind them. */
export function PortfolioCards({ rows, isLoading, error }: Block<TrustRow>) {
    const { filters } = useFilters();
    return (
        <>
            {error && <ErrorCard what="Portfolio status" message={error} />}
            <section className="grid flex-1 auto-rows-fr grid-cols-[repeat(auto-fit,minmax(max(28rem,calc(50%-0.5rem)),1fr))] gap-4" aria-label="Status per portfolio">
                {isLoading
                    ? Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-80 rounded-xl bg-white" />)
                    : rows.map((r) => <PortfolioCard key={r.code} row={r} month={filters.month} />)}
                {!isLoading && !error && rows.length === 0 && (
                    <p className="text-sm text-dis-muted-text">No portfolio status yet: the trust snapshot has not run.</p>
                )}
            </section>
        </>
    );
}
