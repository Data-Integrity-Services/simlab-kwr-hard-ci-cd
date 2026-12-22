import { useMemo } from "react";
import { TryAgain } from "@/components/kw/error-card";
import { AmountCells } from "@/components/kw/income-statement/amount-cells";
import { TableCell, TableRow } from "@/components/ui/table";
import { useKwQuery } from "@/hooks/use-kw-query";
import { r2AccountsQuery } from "@/lib/kw/dax";
import { useFilters } from "@/lib/kw/filters";
import { readAccounts, type FavourableRule } from "@/lib/kw/statement";
import { cn } from "@/lib/utils";

function MessageRow({ children, error = false }: { children: React.ReactNode; error?: boolean }) {
    return (
        <TableRow>
            <TableCell colSpan={8} className={cn("pl-10! text-xs", error ? "text-unfavourable" : "text-dis-muted-text")}>
                {children}
            </TableCell>
        </TableRow>
    );
}

/** The accounts under one tree line (or all unmapped accounts), loaded when the line is opened. */
export function AccountRows({ tree, line, rule, hasPrior }: { tree: string; line: string | null; rule: FavourableRule | null; hasPrior: boolean }) {
    const { filters } = useFilters();
    const q = useKwQuery(r2AccountsQuery(filters, tree, line));
    const accounts = useMemo(() => readAccounts(q.table), [q.table]);
    if (q.isLoading) return <MessageRow>Loading accounts…</MessageRow>;
    if (q.error) return <MessageRow error>Accounts could not be loaded. {q.error} <TryAgain /></MessageRow>;
    if (accounts.length === 0) return <MessageRow>No amounts on these accounts for the period.</MessageRow>;
    return (
        <>
            {accounts.map((a) => (
                <TableRow key={a.code} className="text-xs text-dis-muted-text">
                    <TableCell className="py-1 pl-10! whitespace-normal">
                        {a.code} · {a.description}
                    </TableCell>
                    <AmountCells a={a} rule={rule} hasPrior={hasPrior} />
                </TableRow>
            ))}
        </>
    );
}
