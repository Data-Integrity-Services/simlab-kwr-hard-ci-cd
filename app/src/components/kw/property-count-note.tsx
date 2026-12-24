import { Info } from "lucide-react";
import { propertyCountChanges } from "@/lib/kw/operations";
import { formatMonth } from "@/lib/kw/format";

/**
 * Says when the number of reporting properties changes inside a trend window, e.g.
 * inactive properties that stop after their last closed month (found 2026-12-17: two
 * inactive properties stop after May 2026, so June onward has 34 instead of 36).
 */
export function PropertyCountNote({ points }: { points: { month: string; properties: number | null }[] }) {
    const changes = propertyCountChanges(points);
    if (changes.length === 0) return null;
    return (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-dis-muted-text">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
                Not like-for-like:{" "}
                {changes
                    .map((c) => `${c.from} properties report until ${formatMonth(prevMonth(c.month))}, ${c.to} from ${formatMonth(c.month)}`)
                    .join("; ")}
                . Properties that are no longer active stop reporting after their last closed month, so totals step down there.
            </span>
        </p>
    );
}

function prevMonth(key: string): string {
    const d = new Date(`${key}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - 1);
    return d.toISOString().slice(0, 10);
}
