import { Download } from "lucide-react";
import { ExportFailed } from "@/components/kw/export-failed";
import { useExport } from "@/components/kw/use-export";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { fileName, toCsv, type ExportTable } from "@/lib/kw/export";

/** "Export" on a chart or table card: CSV or Excel of what the card shows. `data` is called on export; it never runs a query. */
export function ExportMenu({ title, data }: { title: string; data: () => ExportTable }) {
    const { run, failed } = useExport();
    const save = (ext: "csv" | "xlsx") =>
        run(async (context) => {
            const table = data();
            const blob =
                ext === "csv"
                    ? new Blob([toCsv(title, context, table)], { type: "text/csv;charset=utf-8" })
                    : await (await import("@/lib/kw/export-xlsx")).toXlsx(title, context, table);
            return { name: fileName(context, table, ext), blob };
        });
    return (
        <div className="-my-1 flex items-center gap-2 text-xs">
            {failed && <ExportFailed />}
            <DropdownMenu>
                <DropdownMenuTrigger
                    aria-label={`Export: ${title}`}
                    className="flex h-7 items-center gap-1 rounded-md px-2 font-medium text-dis-muted-text hover:bg-secondary hover:text-dis-navy focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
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
