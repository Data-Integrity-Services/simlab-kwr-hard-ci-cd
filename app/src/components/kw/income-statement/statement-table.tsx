import { Fragment, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { AccountRows } from "@/components/kw/income-statement/account-rows";
import { AmountCells } from "@/components/kw/income-statement/amount-cells";
import type { IncomeStatementData } from "@/components/kw/income-statement/data";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SECTION_LABEL } from "@/lib/kw/constants";
import { IS_TREE, UNMAPPED_TREE, type Section } from "@/lib/kw/dax";
import { formatAmount } from "@/lib/kw/format";
import { NO_AMOUNTS, SECTION_RULE, hasUnmapped, type Amounts, type StatementLine } from "@/lib/kw/statement";
import { cn } from "@/lib/utils";

function NotPartOfNoi() {
    return (
        <Badge variant="outline" className="ml-2 border-dis-muted-text/40 align-middle text-[10px] font-medium text-dis-muted-text normal-case">
            not part of NOI
        </Badge>
    );
}

function ExpandButton({ open, onClick, children }: { open: boolean; onClick: () => void; children: ReactNode }) {
    return (
        <button type="button" className="flex items-center gap-1 text-left hover:text-dis-accent" onClick={onClick} aria-expanded={open}>
            {open ? <ChevronDown className="size-3.5 shrink-0" /> : <ChevronRight className="size-3.5 shrink-0" />}
            {children}
        </button>
    );
}

interface OpenLines {
    has: (key: string) => boolean;
    toggle: (key: string) => void;
}

function useOpenLines(): OpenLines {
    const [open, setOpen] = useState<Set<string>>(new Set());
    const toggle = (key: string) =>
        setOpen((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });
    return { has: (key) => open.has(key), toggle };
}

function SectionRows({ section, lines, total, open, hasPrior }: { section: Section; lines: StatementLine[]; total: Amounts; open: OpenLines; hasPrior: boolean }) {
    const belowTheLine = section === "Total below the line";
    const rule = SECTION_RULE[section];
    return (
        <>
            <TableRow className="bg-dis-page hover:bg-dis-page">
                <TableCell colSpan={8} className="pt-4 pl-3! text-xs font-semibold tracking-wide text-dis-navy uppercase">
                    {SECTION_LABEL[section].header}
                    {belowTheLine && <NotPartOfNoi />}
                </TableCell>
            </TableRow>
            {lines.map((line) => {
                const key = `${IS_TREE}|${line.code}`;
                return (
                    <Fragment key={key}>
                        <TableRow>
                            <TableCell className={cn("py-1.5 whitespace-normal", line.indent > 4 ? "pl-8!" : "pl-5!")}>
                                <ExpandButton open={open.has(key)} onClick={() => open.toggle(key)}>
                                    {line.description}
                                </ExpandButton>
                            </TableCell>
                            <AmountCells a={line} rule={rule} hasPrior={hasPrior} />
                        </TableRow>
                        {open.has(key) && <AccountRows tree={IS_TREE} line={line.code} rule={rule} hasPrior={hasPrior} />}
                    </Fragment>
                );
            })}
            <TableRow className="border-t-2 border-dis-navy/30 font-semibold">
                <TableCell className="py-2 pl-3! whitespace-normal">
                    {SECTION_LABEL[section].total}
                    {belowTheLine && <NotPartOfNoi />}
                </TableCell>
                <AmountCells a={total} rule={rule} hasPrior={hasPrior} />
            </TableRow>
        </>
    );
}

function UnmappedRows({ amount, open, hasPrior }: { amount: number | null; open: OpenLines; hasPrior: boolean }) {
    const nonZero = hasUnmapped(amount);
    return (
        <>
            <TableRow className={cn("font-semibold", nonZero && "bg-unfavourable/10 hover:bg-unfavourable/15")}>
                <TableCell className="py-2 pl-3! whitespace-normal">
                    <ExpandButton open={open.has(UNMAPPED_TREE)} onClick={() => open.toggle(UNMAPPED_TREE)}>
                        Unmapped accounts
                    </ExpandButton>
                </TableCell>
                <TableCell className={cn("text-right tabular-nums", nonZero && "text-unfavourable")}>{formatAmount(amount)}</TableCell>
                <TableCell colSpan={6} className="text-xs whitespace-normal font-normal text-dis-muted-text">
                    Actuals on accounts outside the KW tree. Not included in any line above.
                </TableCell>
            </TableRow>
            {open.has(UNMAPPED_TREE) && <AccountRows tree={UNMAPPED_TREE} line={null} rule={null} hasPrior={hasPrior} />}
        </>
    );
}

/** The kw_is statement: revenue, opex, NOI, below the line and unmapped accounts. A line opens its accounts. */
export function StatementTable({ lines, totals, noi, hasPrior, isLoading }: IncomeStatementData) {
    const open = useOpenLines();
    if (isLoading) return <Skeleton className="h-[480px] rounded-xl bg-white" />;
    const section = (s: Section) => <SectionRows section={s} lines={lines[s]} total={totals[s]} open={open} hasPrior={hasPrior} />;
    return (
        <Card className="py-0">
            <CardContent className="overflow-x-auto px-0">
                {/* fixed columns: long names wrap, so the table never needs a horizontal scrollbar on a desktop screen */}
                <Table className="min-w-[860px] table-fixed text-xs xl:min-w-0 2xl:text-sm [&_:is(td,th)]:px-1.5 [&_:is(td,th):last-child]:pr-3">
                    <TableHeader className="bg-white">
                        <TableRow className="[&>th]:align-bottom [&>th]:whitespace-normal">
                            <TableHead className="w-[25%] pl-3!">Line</TableHead>
                            <TableHead className="w-[12.5%] text-right">Actual</TableHead>
                            <TableHead className="w-[12.5%] text-right">Budget</TableHead>
                            <TableHead className="w-[11%] text-right">Variance</TableHead>
                            <TableHead className="w-[7.5%] text-right">Variance %</TableHead>
                            <TableHead className="w-[13%] border-l border-dis-border text-right">Last year</TableHead>
                            <TableHead className="w-[11%] text-right">Change</TableHead>
                            <TableHead className="w-[7.5%] text-right">Change %</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {section("Total revenue")}
                        {section("Total operating expenses")}
                        <TableRow className="border-y-2 border-dis-navy bg-secondary font-bold text-dis-navy hover:bg-secondary">
                            <TableCell className="py-2.5 pl-3!">NOI</TableCell>
                            <AmountCells a={noi ?? NO_AMOUNTS} rule="higher" hasPrior={hasPrior} />
                        </TableRow>
                        {section("Total below the line")}
                        <UnmappedRows amount={noi?.unmapped ?? null} open={open} hasPrior={hasPrior} />
                    </TableBody>
                </Table>
            </CardContent>
        </Card>
    );
}
