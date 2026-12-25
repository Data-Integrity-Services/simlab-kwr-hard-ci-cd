import { Download } from "lucide-react";
import { ExportFailed } from "@/components/kw/export-failed";
import { useExport } from "@/components/kw/use-export";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { exportDisabledReason, fileName, toCsv, type ExportState, type ExportTable } from "@/lib/kw/export";

/** "Export" on a chart or table card: CSV or Excel of what the card shows. `data` is called on export; it never runs a query. */
export function ExportMenu({ title, data, loading, error, empty }: { title: string; data: () => ExportTable } & ExportState) {
    const { run, busy, failed } = useExport();
    const reason = exportDisabledReason({ loading, error, empty });
    const disabled = reason !== null || busy;
    const save = (ext: "csv" | "xlsx") => {
        const table = data();
        if (table.rows.length === 0) return;
        return run(async (context) => {
            const blob =
                ext === "csv"
                    ? new Blob([toCsv(title, context, table)], { type: "text/csv;charset=utf-8" })
                    : await (await import("@/lib/kw/export-xlsx")).toXlsx(title, context, table);
            return { name: fileName(context, table, ext, title), blob };
        });
    };
    return (
        <div className="-my-1 flex items-center gap-2 text-xs">
            {failed && <ExportFailed />}
            <DropdownMenu>
                <DropdownMenuTrigger
                    aria-label={`Export: ${title}`}
                    disabled={disabled}
                    title={reason ?? (busy ? "Exporting…" : undefined)}
                    className="flex h-7 items-center gap-1 rounded-md px-2 font-medium text-dis-muted-text hover:bg-secondary hover:text-dis-navy focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-dis-muted-text"
                >
                    <Download className="size-3.5" aria-hidden />
                    Export
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => void save("csv")}>CSV</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => void save("xlsx")}>Excel (.xlsx)</DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
    );
}
