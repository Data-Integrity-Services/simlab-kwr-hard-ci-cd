import type { ReactNode } from "react";
import { AskTablePreview } from "@/components/kw/ask-table-preview";
import { CardActions } from "@/components/kw/card-actions";
import { CardHeading } from "@/components/kw/card-heading";
import { Card, CardAction, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { displayValue, exportTable, type ExportColumn } from "@/lib/kw/export";
import { cn } from "@/lib/utils";

/** The cell shows the value in its kind's format, unless `render` draws it differently. */
export interface Column<T> extends ExportColumn<T> {
    key: string;
    render?: (row: T) => ReactNode;
    className?: (row: T) => string | undefined;
}

const numeric = ({ kind = "text" }: { kind?: string }) => !["text", "month", "date"].includes(kind);

/** A titled card with a plain table; numbers right-aligned with tabular figures. */
export function SimpleTable<T>({
    title,
    help,
    period,
    ask,
    columns,
    rows,
    rowKey,
    footer,
    loading,
    error,
}: {
    title: string;
    help?: string;
    period?: string;
    ask?: boolean;
    columns: Column<T>[];
    rows: T[];
    rowKey: (row: T) => string;
    footer?: T;
    loading?: boolean;
    error?: string | boolean;
}) {
    if (loading) return <Skeleton className="h-60 rounded-xl bg-white" />;
    const tableData = () => exportTable(columns, footer ? [...rows, footer] : rows);
    const cells = (row: T, bold = false) =>
        columns.map((c) => (
            <TableCell key={c.key} className={cn(numeric(c) && "text-right tabular-nums", bold && "font-semibold", c.className?.(row))}>
                {c.render ? c.render(row) : displayValue(c.value(row), c.kind)}
            </TableCell>
        ));
    const table = (
        <Table aria-label={title}>
            <TableHeader className="sticky top-0 z-[1] bg-white shadow-[0_1px_0_var(--color-dis-border)]">
                <TableRow>
                    {columns.map((c) => (
                        <TableHead key={c.key} className={cn("align-bottom whitespace-normal", numeric(c) && "text-right")}>
                            {c.label}
                        </TableHead>
                    ))}
                </TableRow>
            </TableHeader>
            <TableBody>
                {rows.map((r) => (
                    <TableRow key={rowKey(r)}>{cells(r)}</TableRow>
                ))}
                {footer && <TableRow className="border-t-2 border-dis-navy/30">{cells(footer, true)}</TableRow>}
            </TableBody>
        </Table>
    );
    return (
        <Card className="gap-2 py-4">
            <CardHeader className="px-4">
                <CardHeading title={title} help={help} />
                <CardAction>
                    <CardActions title={title} help={help} kind="table" data={tableData} preview={<AskTablePreview>{table}</AskTablePreview>} period={period} ask={ask} loading={loading} error={error} empty={rows.length === 0} />
                </CardAction>
            </CardHeader>
            {/* one scroll area (not the inner one of Table), so the header stays in view and a scrollbar is never out of sight */}
            <CardContent className="max-h-[520px] overflow-auto px-0 [&_[data-slot=table-container]]:overflow-visible [&_:is(td,th):first-child]:pl-4 [&_:is(td,th):last-child]:pr-4">
                {table}
            </CardContent>
        </Card>
    );
}
