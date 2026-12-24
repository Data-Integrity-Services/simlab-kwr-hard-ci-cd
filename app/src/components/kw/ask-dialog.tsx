import { useRef, type ReactNode, type RefObject } from "react";
import { AskChat } from "@/components/kw/ask-chat";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import type { AskContext } from "@/lib/kw/ask";

export interface AskDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    context: AskContext;
    triggerRef?: RefObject<HTMLElement | null>;
    preview?: ReactNode;
    wide?: boolean;
}

export function AskDialog({ open, onOpenChange, title, context, triggerRef, preview, wide = false }: AskDialogProps) {
    const contentRef = useRef<HTMLDivElement>(null);
    const contextKey = JSON.stringify([
        context.page,
        context.pageId ?? "",
        context.kind ?? "",
        context.card ?? "",
        context.help ?? "",
        context.metric ?? "",
        context.value ?? "",
        context.subtext ?? "",
        context.rowsText ?? "",
        context.portfolio,
        context.property ?? "",
        context.month ?? "",
        context.period ?? "",
    ]);

    const contentClass =
        wide && preview
            ? "flex h-[min(860px,92dvh)] max-h-[92dvh] max-w-5xl flex-col gap-3 overflow-y-auto bg-dis-page p-4"
            : preview
              ? "flex max-h-[90dvh] max-w-2xl flex-col gap-4 overflow-y-auto bg-dis-page p-5"
              : "flex h-[min(640px,88dvh)] max-h-[88dvh] max-w-2xl flex-col gap-3 overflow-hidden bg-dis-page p-5";

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                ref={contentRef}
                onOpenAutoFocus={(e) => {
                    const input = contentRef.current?.querySelector<HTMLElement>('textarea[aria-label="Ask a question"]');
                    if (input) {
                        e.preventDefault();
                        input.focus();
                    }
                }}
                onCloseAutoFocus={(e) => {
                    if (triggerRef?.current) {
                        e.preventDefault();
                        triggerRef.current.focus();
                    }
                }}
                className={contentClass}
            >
                <DialogHeader className="shrink-0 pr-8">
                    <DialogTitle className="text-base font-semibold text-dis-navy">{title}</DialogTitle>
                    <DialogDescription className="sr-only">Ask the data agent about {title}</DialogDescription>
                </DialogHeader>
                {preview && (
                    <div className={wide ? "flex h-[min(250px,35dvh)] min-h-[180px] shrink-0 flex-col" : "shrink-0"}>
                        {preview}
                    </div>
                )}
                {open && (
                    <AskChat
                        key={contextKey}
                        context={context}
                        className={wide && preview ? "min-h-[220px] flex-1" : preview ? "min-h-[14rem] flex-1" : "min-h-0 flex-1"}
                    />
                )}
            </DialogContent>
        </Dialog>
    );
}
