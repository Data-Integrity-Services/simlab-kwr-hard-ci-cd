import { displayValue, type ExportTable } from "@/lib/kw/export";
import { cn } from "@/lib/utils";

const isText = (kind: string) => ["text", "month", "date"].includes(kind);

/** The rows of a table card, plain, for the pop-up. */
export function AskTablePreview({ table, title }: { table: ExportTable; title: string }) {
    return (
        <div className="min-h-0 flex-1 overflow-auto">
            <table className="w-full text-sm" aria-label={title}>
                <thead className="sticky top-0 bg-white text-left text-dis-muted-text shadow-[0_1px_0_var(--color-dis-border)]">
                    <tr>
                        {table.columns.map((c) => (
                            <th key={c.label} scope="col" className={cn("px-2 py-1.5 align-bottom font-medium", !isText(c.kind) && "text-right")}>
                                {c.label}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {table.rows.map((row, i) => (
                        <tr key={i} className="border-t border-dis-border/60">
                            {table.columns.map((c, j) => (
                                <td key={c.label} className={cn("px-2 py-1.5", !isText(c.kind) && "text-right tabular-nums")}>
                                    {displayValue(row[j] ?? null, c.kind)}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
