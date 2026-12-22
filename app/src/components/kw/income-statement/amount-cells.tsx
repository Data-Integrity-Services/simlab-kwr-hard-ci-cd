import { TableCell } from "@/components/ui/table";
import { formatAmount, formatPercent } from "@/lib/kw/format";
import { favourable, type Amounts, type FavourableRule } from "@/lib/kw/statement";
import { cn } from "@/lib/utils";

/** Green or red text by the rule; no colour below the line (BR-10). */
function toneOf(difference: number | null, rule: FavourableRule | null): string {
    const fav = rule ? favourable(difference, rule) : 0;
    return fav === 1 ? "text-favourable" : fav === -1 ? "text-unfavourable" : "";
}

/** Actual, budget and variance, then the same period last year and the change (dashes when last year is not complete). */
export function AmountCells({ a, rule, hasPrior }: { a: Amounts; rule: FavourableRule | null; hasPrior: boolean }) {
    const tone = toneOf(a.variance, rule);
    const changeTone = hasPrior ? toneOf(a.change, rule) : "";
    return (
        <>
            <TableCell className="text-right tabular-nums">{formatAmount(a.actual)}</TableCell>
            <TableCell className="text-right tabular-nums">{formatAmount(a.budget)}</TableCell>
            <TableCell className={cn("text-right tabular-nums", tone)}>{formatAmount(a.variance)}</TableCell>
            <TableCell className={cn("text-right tabular-nums", tone)}>{formatPercent(a.variancePct)}</TableCell>
            <TableCell className="border-l border-dis-border text-right tabular-nums">{formatAmount(hasPrior ? a.prior : null)}</TableCell>
            <TableCell className={cn("text-right tabular-nums", changeTone)}>{formatAmount(hasPrior ? a.change : null)}</TableCell>
            <TableCell className={cn("text-right tabular-nums", changeTone)}>{formatPercent(hasPrior ? a.changePct : null)}</TableCell>
        </>
    );
}
