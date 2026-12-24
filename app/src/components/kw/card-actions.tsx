import type { ReactNode } from "react";
import { AskButton } from "@/components/kw/ask-button";
import { ExportMenu } from "@/components/kw/export-menu";
import type { ExportState, ExportTable } from "@/lib/kw/export";

export interface CardActionsProps extends ExportState {
    title: string;
    help?: string;
    kind: "chart" | "table";
    data: () => ExportTable;
    preview?: ReactNode;
    period?: string;
    month?: string | null;
    ask?: boolean;
}

export function CardActions({ title, help, kind, data, preview, period, month, ask = true, loading, error, empty }: CardActionsProps) {
    return (
        <div className="flex shrink-0 items-center gap-1 whitespace-nowrap">
            {ask && !loading && !error && !empty && <AskButton title={title} help={help} kind={kind} data={data} preview={preview} period={period} month={month} />}
            <ExportMenu title={title} data={data} loading={loading} error={error} empty={empty} />
        </div>
    );
}
