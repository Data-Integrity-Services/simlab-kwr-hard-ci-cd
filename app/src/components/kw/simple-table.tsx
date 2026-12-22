import type { ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export interface Column<T> {
    key: string;
    label: string;
    numeric?: boolean;
    render: (row: T) => ReactNode;
    className?: (row: T) => string | undefined;
}

/** A titled card with a plain table; numbers right-aligned with tabular figures. */
export function SimpleTable<T>({
    title,
    subtitle,
    columns,
    rows,
    rowKey,
    footer,
}: {
    title: string;
    subtitle?: string;
    columns: Column<T>[];
    rows: T[];
    rowKey: (row: T) => string;
    footer?: T;
}) {
    const cells = (row: T, bold = false) =>
        columns.map((c) => (
            <TableCell key={c.key} className={cn(c.numeric && "text-right tabular-nums", bold && "font-semibold", c.className?.(row))}>
                {c.render(row)}
            </TableCell>
        ));
    return (
        <Card className="gap-2 py-4">
            <CardHeader className="px-4">
                <CardTitle className="text-sm text-dis-navy">{title}</CardTitle>
                {subtitle && <p className="text-xs text-dis-muted-text">{subtitle}</p>}
            </CardHeader>
            {/* one scroll area (not the inner one of Table), so the header stays in view and a scrollbar is never out of sight */}
            <CardContent className="max-h-[520px] overflow-auto px-0 [&_[data-slot=table-container]]:overflow-visible [&_:is(td,th):first-child]:pl-4 [&_:is(td,th):last-child]:pr-4">
                <Table>
                    <TableHeader className="sticky top-0 z-[1] bg-white shadow-[0_1px_0_var(--color-dis-border)]">
                        <TableRow>
                            {columns.map((c) => (
                                <TableHead key={c.key} className={cn("align-bottom whitespace-normal", c.numeric && "text-right")}>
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
            </CardContent>
        </Card>
    );
}
