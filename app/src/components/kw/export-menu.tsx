import { useState } from "react";
import { Download } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { fileName, toCsv, type ExportContext, type ExportTable } from "@/lib/kw/export";
import { useFilters } from "@/lib/kw/filters";

function save(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** "Export" on a chart or table card: CSV or Excel of what the card shows. `data` is called on export; it never runs a query. */
export function ExportMenu({ title, data }: { title: string; data: () => ExportTable }) {
    const { filters, page, portfolios, properties } = useFilters();
    const [failed, setFailed] = useState(false);
    const run = async (ext: "csv" | "xlsx") => {
        setFailed(false);
        try {
            const context: ExportContext = {
                page,
                portfolio: portfolios.find((p) => p.value === filters.portfolio)?.label ?? filters.portfolio ?? "All portfolios",
                property: properties.find((p) => p.value === filters.property)?.label ?? filters.property ?? "All properties",
                month: filters.month,
                period: filters.period,
            };
            const table = data();
            const blob =
                ext === "csv"
                    ? new Blob([toCsv(title, context, table)], { type: "text/csv;charset=utf-8" })
                    : await (await import("@/lib/kw/export-xlsx")).toXlsx(title, context, table);
            save(blob, fileName(context, table, ext));
        } catch (e) {
            console.error("Export failed", e);
            setFailed(true);
        }
    };
    return (
        <div className="-my-1 flex items-center gap-2 text-xs">
            {failed && (
                <span role="alert" className="text-unfavourable">
                    Export failed. Reload the page and try again.
                </span>
            )}
            <DropdownMenu>
                <DropdownMenuTrigger
                    aria-label={`Export: ${title}`}
                    className="flex h-7 items-center gap-1 rounded-md px-2 font-medium text-dis-muted-text hover:bg-secondary hover:text-dis-navy focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                    <Download className="size-3.5" aria-hidden />
                    Export
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => void run("csv")}>CSV</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => void run("xlsx")}>Excel (.xlsx)</DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
    );
}
