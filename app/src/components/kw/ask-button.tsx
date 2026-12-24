import { useRef, useState, type ReactNode } from "react";
import { MessageSquare } from "lucide-react";
import { AskDialog } from "@/components/kw/ask-dialog";
import { AskTablePreview } from "@/components/kw/ask-table-preview";
import { useAskContext } from "@/hooks/use-ask-context";
import { formatExportTable } from "@/lib/kw/ask";
import { dataAgentOn } from "@/lib/kw/env";
import type { ExportTable } from "@/lib/kw/export";
import { useFilters } from "@/lib/kw/filters";

export interface AskButtonProps {
    title: string;
    help?: string;
    kind: "chart" | "table";
    data: () => ExportTable;
    preview?: ReactNode;
    period?: string;
    month?: string | null;
    enabled?: boolean;
}

export function AskButton(props: AskButtonProps) {
    if (!dataAgentOn || props.enabled === false) return null;
    return <AskButtonInner {...props} />;
}

function AskButtonInner(props: AskButtonProps) {
    const { page } = useFilters();
    if (page === "R8") return null;
    return <AskButtonControl {...props} />;
}

function AskButtonControl({ title, help, kind, data, preview, period, month }: AskButtonProps) {
    const [open, setOpen] = useState(false);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const table = open ? data() : null;
    const context = useAskContext({
        kind,
        card: title,
        help,
        period,
        month,
        monthly: table?.monthly,
        rowsText: table ? formatExportTable(table) : undefined,
    });

    return (
        <>
            <button
                ref={triggerRef}
                type="button"
                aria-label={`Ask AI: ${title}`}
                aria-haspopup="dialog"
                aria-expanded={open}
                onClick={() => setOpen(true)}
                className="-my-1 flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-medium text-dis-muted-text transition-colors hover:bg-secondary hover:text-dis-navy focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
                <MessageSquare className="size-3.5" aria-hidden />
                Ask AI
            </button>
            <AskDialog
                open={open}
                onOpenChange={setOpen}
                title={title}
                context={context}
                triggerRef={triggerRef}
                preview={preview ?? (table && <AskTablePreview table={table} title={title} />)}
            />
        </>
    );
}
