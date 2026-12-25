import { Fragment, useCallback, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { AskTablePreview } from "@/components/kw/ask-table-preview";
import { CardActions } from "@/components/kw/card-actions";
import { CardHeading } from "@/components/kw/card-heading";
import { AccountRows, type ShowAccounts } from "@/components/kw/income-statement/account-rows";
import { AmountCells } from "@/components/kw/income-statement/amount-cells";
import type { IncomeStatementData } from "@/components/kw/income-statement/data";
import { lineKey, statementExport } from "@/components/kw/income-statement/statement-export";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SECTION_LABEL } from "@/lib/kw/constants";
import { IS_TREE, UNMAPPED_TREE, type Section } from "@/lib/kw/dax";
import { formatAmount } from "@/lib/kw/format";
import { NO_AMOUNTS, SECTION_RULE, hasUnmapped, type AccountRow, type Amounts, type StatementLine } from "@/lib/kw/statement";
import { cn } from "@/lib/utils";

function NotPartOfNoi() {
    return (
        <Badge variant="outline" className="ml-2 border-dis-muted-text/40 align-middle text-[10px] font-medium text-dis-muted-text normal-case">
            not part of NOI
        </Badge>
    );
}

function ExpandButton({ open, onClick, children }: { open: boolean; onClick?: () => void; children: ReactNode }) {
    if (!onClick) return children;
    return (
        <button type="button" className="flex items-center gap-1 text-left hover:text-dis-accent" onClick={onClick} aria-expanded={open}>
            {open ? <ChevronDown className="size-3.5 shrink-0" /> : <ChevronRight className="size-3.5 shrink-0" />}
            {children}
        </button>
    );
}

interface OpenLines {
    /** Tells the export which accounts an open line shows. */
    onShown: ShowAccounts;
    has: (key: string) => boolean;
    /** Left out in the Ask AI pop-up, where the lines cannot be opened. */
    toggle?: (key: string) => void;
}

function useOpenLines(): Omit<OpenLines, "onShown"> {
    const [open, setOpen] = useState<Set<string>>(new Set());
    const toggle = (key: string) =>
        setOpen((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });
    return { has: (key: string) => open.has(key), toggle };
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
                const key = lineKey(line.code);
                return (
                    <Fragment key={key}>
                        <TableRow>
                            <TableCell className={cn("py-1.5 whitespace-normal", line.indent > 4 ? "pl-8!" : "pl-5!")}>
                                <ExpandButton open={open.has(key)} onClick={open.toggle && (() => open.toggle?.(key))}>
                                    {line.description}
                                </ExpandButton>
                            </TableCell>
                            <AmountCells a={line} rule={rule} hasPrior={hasPrior} />
                        </TableRow>
                        {open.has(key) && <AccountRows tree={IS_TREE} line={line.code} rule={rule} hasPrior={hasPrior} exportKey={key} onShown={open.onShown} />}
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
                    <ExpandButton open={open.has(UNMAPPED_TREE)} onClick={open.toggle && (() => open.toggle?.(UNMAPPED_TREE))}>
                        Unmapped accounts
                    </ExpandButton>
                </TableCell>
                <TableCell className={cn("text-right tabular-nums", nonZero && "text-unfavourable")}>{formatAmount(amount)}</TableCell>
                <TableCell colSpan={6} className="text-xs whitespace-normal font-normal text-dis-muted-text">
                    Actuals on accounts outside the KW tree. Not included in any line above.
                </TableCell>
            </TableRow>
            {open.has(UNMAPPED_TREE) && <AccountRows tree={UNMAPPED_TREE} line={null} rule={null} hasPrior={hasPrior} exportKey={UNMAPPED_TREE} onShown={open.onShown} />}
        </>
    );
}

type Statement = Pick<IncomeStatementData, "lines" | "totals" | "noi" | "hasPrior">;

function StatementGrid({ lines, totals, noi, hasPrior, open }: Statement & { open: OpenLines }) {
    const section = (s: Section) => <SectionRows section={s} lines={lines[s]} total={totals[s]} open={open} hasPrior={hasPrior} />;
    return (
        <Table aria-label="Statement" className="min-w-[860px] table-fixed text-xs xl:min-w-0 2xl:text-sm [&_:is(td,th)]:px-1.5 [&_:is(td,th):last-child]:pr-3">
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
    );
}

/** The rows in the pop-up are a second copy: the export follows only the card. */
const NOT_SHOWN: ShowAccounts = () => undefined;

const HELP = "Click a line to see its accounts. An export has the lines shown, with the accounts of the lines that are open.";

/** The kw_is statement: revenue, opex, NOI, below the line and unmapped accounts. A line opens its accounts. */
export function StatementTable({ lines, totals, noi, hasPrior, isLoading, error }: IncomeStatementData) {
    const accounts = useRef(new Map<string, AccountRow[]>());
    const [openState, setOpenState] = useState<Record<string, { loading: boolean; error: boolean }>>({});
    const onShown = useCallback<ShowAccounts>((key, rows, state) => {
        accounts.current.set(key, rows);
        if (!state) return;
        setOpenState((prev) => {
            const cur = prev[key];
            if (cur?.loading === state.loading && cur?.error === state.error) return prev;
            if (!state.loading && !state.error) {
                if (!cur) return prev;
                const next = { ...prev };
                delete next[key];
                return next;
            }
            return { ...prev, [key]: state };
        });
    }, []);
    const open: OpenLines = { ...useOpenLines(), onShown };
    const statement = { lines, totals, noi, hasPrior };
    if (isLoading) return <Skeleton className="h-[480px] rounded-xl bg-white" />;
    const accountsLoading = Object.values(openState).some((s) => s.loading);
    const accountsError = Object.values(openState).some((s) => s.error);
    const empty = !noi && Object.values(lines).every((l) => l.length === 0);
    return (
        <Card className="gap-2 pt-4 pb-0">
            <CardHeader className="px-4">
                <CardHeading title="Statement" help={HELP} />
                <CardAction>
                    <CardActions
                        title="Statement"
                        help={HELP}
                        kind="table"
                        loading={accountsLoading}
                        error={Boolean(error) || accountsError}
                        empty={empty}
                        data={() => statementExport(statement, accounts.current)}
                        preview={<AskTablePreview><StatementGrid {...statement} open={{ has: open.has, onShown: NOT_SHOWN }} /></AskTablePreview>}
                    />
                </CardAction>
            </CardHeader>
            <CardContent className="overflow-x-auto px-0">
                {/* fixed columns: long names wrap, so the table never needs a horizontal scrollbar on a desktop screen */}
                <StatementGrid {...statement} open={open} />
            </CardContent>
        </Card>
    );
}
