import { TableCell } from "@/components/ui/table";
import { formatAmount, formatPercent } from "@/lib/kw/format";
import { favourable, type Amounts, type FavourableRule } from "@/lib/kw/statement";
import { cn } from "@/lib/utils";

/** Actual, budget, variance and variance %; the variance is coloured by the rule (none below the line, BR-10). */
export function AmountCells({ a, rule }: { a: Amounts; rule: FavourableRule | null }) {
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
