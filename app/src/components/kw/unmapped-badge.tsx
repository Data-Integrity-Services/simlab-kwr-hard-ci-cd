import { Badge } from "@/components/ui/badge";
import { formatAmount } from "@/lib/kw/format";
import { hasUnmapped } from "@/lib/kw/statement";

/** Red badge with the amount on accounts outside the KW tree; nothing when it is zero. */
export function UnmappedBadge({ amount, title }: { amount: number | null | undefined; title?: string }) {
    if (!hasUnmapped(amount)) return null;
    return (
        <Badge variant="outline" className="border-unfavourable text-unfavourable" title={title}>
            Unmapped {formatAmount(amount)}
        </Badge>
    );
}
