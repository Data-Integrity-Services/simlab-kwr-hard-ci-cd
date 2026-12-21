import { Fragment, useMemo, useState } from "react";
import { ArrowLeft, ChevronDown, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErrorCard } from "@/components/kw/error-card";
import { PageHeader } from "@/components/kw/page-header";
import { useKwQuery } from "@/hooks/use-kw-query";
import { IS_TREE, SECTIONS, UNMAPPED_TREE, r2AccountsQuery, r2LinesQuery, r2NoiQuery, r2SectionsQuery, type KwFilters, type Section } from "@/lib/kw/dax";
import { useFilters } from "@/lib/kw/filters";
import { formatAmount, formatPercent } from "@/lib/kw/format";
import {
    SECTION_LABEL,
    SECTION_RULE,
    favourable,
    readAccounts,
    readLines,
    readNoi,
    readSections,
    type Amounts,
    type FavourableRule,
} from "@/lib/kw/statement";
import { cn } from "@/lib/utils";

/** R-2 Income statement (kw_is tree), app_plan.md section 6. */
export function IncomeStatement() {
    const { filters, drillFrom, backFromDrill } = useFilters();
    const ready = filters.month !== null;
    const linesQ = useKwQuery(ready ? r2LinesQuery(filters) : null);
    const sectionsQ = useKwQuery(ready ? r2SectionsQuery(filters) : null);
    const noiQ = useKwQuery(ready ? r2NoiQuery(filters) : null);
    const lines = useMemo(() => readLines(linesQ.table), [linesQ.table]);
    const totals = useMemo(() => readSections(sectionsQ.table), [sectionsQ.table]);
    const noi = useMemo(() => readNoi(noiQ.table), [noiQ.table]);
    const [open, setOpen] = useState<Set<string>>(new Set());
    const toggle = (key: string) =>
        setOpen((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });

    const loading = linesQ.isLoading || sectionsQ.isLoading || noiQ.isLoading || !ready;
    const error = linesQ.error ?? sectionsQ.error ?? noiQ.error;
    const unmappedNonZero = noi?.unmapped !== null && noi?.unmapped !== undefined && Math.abs(noi.unmapped) > 0.005;

    const sectionBlock = (section: Section, belowTheLine = false) => (
        <Fragment key={section}>
            <TableRow className="bg-dis-page hover:bg-dis-page">
                <TableCell colSpan={5} className="pt-4 text-xs font-semibold tracking-wide text-dis-navy uppercase">
                    {SECTION_LABEL[section].header}
                    {belowTheLine && <NotPartOfNoi />}
                </TableCell>
            </TableRow>
            {lines[section].map((line) => {
                const key = `${IS_TREE}|${line.code}`;
                const isOpen = open.has(key);
                return (
                    <Fragment key={key}>
                        <TableRow>
                            <TableCell className={cn("py-1.5", line.indent > 4 ? "pl-10" : "pl-6")}>
                                <button
                                    type="button"
                                    className="flex items-center gap-1 text-left hover:text-dis-accent"
                                    onClick={() => toggle(key)}
                                    aria-expanded={isOpen}
                                >
                                    {isOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                                    {line.description}
                                </button>
                            </TableCell>
                            <AmountCells a={line} rule={SECTION_RULE[section]} />
                        </TableRow>
                        {isOpen && <AccountRows filters={filters} tree={IS_TREE} line={line.code} rule={SECTION_RULE[section]} />}
                    </Fragment>
                );
            })}
            <TableRow className="border-t-2 border-dis-navy/30 font-semibold">
                <TableCell className="py-2">
                    {SECTION_LABEL[section].total}
                    {belowTheLine && <NotPartOfNoi />}
                </TableCell>
                <AmountCells a={totals[section]} rule={SECTION_RULE[section]} />
            </TableRow>
        </Fragment>
    );

    return (
        <div className="flex flex-col gap-4 p-6">
            {drillFrom === "R3" && (
                <Button variant="outline" size="sm" className="w-fit" onClick={backFromDrill}>
                    <ArrowLeft /> Back to property comparison
                </Button>
            )}
            <PageHeader
                title="Income statement"
                help="Account lines of the KW income statement for the period. Click a line to see its accounts. Variance colours: green is favourable, red is unfavourable; below-the-line lines are not coloured (BR-10)."
            >
                {unmappedNonZero && (
                    <Badge variant="outline" className="border-unfavourable text-unfavourable">
                        Unmapped {formatAmount(noi?.unmapped)}
                    </Badge>
                )}
            </PageHeader>

            {error && <ErrorCard message={error} />}

            {loading ? (
                <Skeleton className="h-[480px] rounded-xl bg-white" />
            ) : (
                <Card className="py-0">
                    <CardContent className="max-h-[calc(100svh-15rem)] overflow-auto px-0">
                        <Table>
                            <TableHeader className="sticky top-0 z-[1] bg-white shadow-[0_1px_0_var(--color-dis-border)]">
                                <TableRow>
                                    <TableHead className="w-[40%]">Line</TableHead>
                                    <TableHead className="text-right">Actual</TableHead>
                                    <TableHead className="text-right">Budget</TableHead>
                                    <TableHead className="text-right">Variance</TableHead>
                                    <TableHead className="text-right">Variance %</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {sectionBlock("Total revenue")}
                                {sectionBlock("Total operating expenses")}
                                <TableRow className="border-y-2 border-dis-navy bg-secondary font-bold text-dis-navy hover:bg-secondary">
                                    <TableCell className="py-2.5">NOI</TableCell>
                                    <AmountCells a={noi ?? EMPTY} rule="higher" />
                                </TableRow>
                                {sectionBlock(SECTIONS[2], true)}
                                <TableRow className={cn("font-semibold", unmappedNonZero && "bg-unfavourable/10 hover:bg-unfavourable/15")}>
                                    <TableCell className="py-2">
                                        <button
                                            type="button"
                                            className="flex items-center gap-1 text-left hover:text-dis-accent"
                                            onClick={() => toggle(UNMAPPED_TREE)}
                                            aria-expanded={open.has(UNMAPPED_TREE)}
                                        >
                                            {open.has(UNMAPPED_TREE) ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                                            Unmapped accounts
                                        </button>
                                    </TableCell>
                                    <TableCell className={cn("text-right tabular-nums", unmappedNonZero && "text-unfavourable")}>
                                        {formatAmount(noi?.unmapped ?? null)}
                                    </TableCell>
                                    <TableCell colSpan={3} className="text-xs font-normal text-dis-muted-text">
                                        Actuals on accounts outside the KW tree. Not included in any line above.
                                    </TableCell>
                                </TableRow>
                                {open.has(UNMAPPED_TREE) && <AccountRows filters={filters} tree={UNMAPPED_TREE} line={null} rule={null} />}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}
        </div>
    );
}

const EMPTY: Amounts = { actual: null, budget: null, variance: null, variancePct: null };

function NotPartOfNoi() {
    return (
        <Badge variant="outline" className="ml-2 border-dis-muted-text/40 align-middle text-[10px] font-medium text-dis-muted-text normal-case">
            not part of NOI
        </Badge>
    );
}

function AmountCells({ a, rule }: { a: Amounts; rule: FavourableRule | null }) {
    const fav = rule ? favourable(a.variance, rule) : 0;
    const tone = fav === 1 ? "text-favourable" : fav === -1 ? "text-unfavourable" : "";
    return (
        <>
            <TableCell className="text-right tabular-nums">{formatAmount(a.actual)}</TableCell>
            <TableCell className="text-right tabular-nums">{formatAmount(a.budget)}</TableCell>
            <TableCell className={cn("text-right tabular-nums", tone)}>{formatAmount(a.variance)}</TableCell>
            <TableCell className={cn("text-right tabular-nums", tone)}>{formatPercent(a.variancePct)}</TableCell>
        </>
    );
}

function AccountRows({ filters, tree, line, rule }: { filters: KwFilters; tree: string; line: string | null; rule: FavourableRule | null }) {
    const q = useKwQuery(r2AccountsQuery(filters, tree, line));
    const accounts = useMemo(() => readAccounts(q.table), [q.table]);
    if (q.isLoading)
        return (
            <TableRow>
                <TableCell colSpan={5} className="pl-14 text-xs text-dis-muted-text">
                    Loading accounts…
                </TableCell>
            </TableRow>
        );
    if (q.error)
        return (
            <TableRow>
                <TableCell colSpan={5} className="pl-14 text-xs text-unfavourable">
                    Accounts could not be loaded. {q.error}
                </TableCell>
            </TableRow>
        );
    if (accounts.length === 0)
        return (
            <TableRow>
                <TableCell colSpan={5} className="pl-14 text-xs text-dis-muted-text">
                    No amounts on these accounts for the period.
                </TableCell>
            </TableRow>
        );
    return (
        <>
            {accounts.map((a) => (
                <TableRow key={a.code} className="text-xs text-dis-muted-text">
                    <TableCell className="py-1 pl-14">
                        {a.code} · {a.description}
                    </TableCell>
                    <AmountCells a={a} rule={rule} />
                </TableRow>
            ))}
        </>
    );
}
