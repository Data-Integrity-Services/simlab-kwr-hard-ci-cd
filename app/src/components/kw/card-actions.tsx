import type { ReactNode } from "react";
import { AskButton } from "@/components/kw/ask-button";
import { ExportMenu } from "@/components/kw/export-menu";
import type { ExportTable } from "@/lib/kw/export";

export interface CardActionsProps {
    title: string;
    help?: string;
    kind: "chart" | "table";
    data: () => ExportTable;
    preview?: ReactNode;
    period?: string;
    month?: string | null;
    ask?: boolean;
}

export function CardActions({ title, help, kind, data, preview, period, month, ask = true }: CardActionsProps) {
    return (
        <div className="flex shrink-0 items-center gap-1 whitespace-nowrap">
            {ask && <AskButton title={title} help={help} kind={kind} data={data} preview={preview} period={period} month={month} />}
            <ExportMenu title={title} data={data} />
        </div>
    );
}
