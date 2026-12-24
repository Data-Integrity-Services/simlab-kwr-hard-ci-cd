import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { AskChat } from "@/components/kw/ask-chat";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { AskContext } from "@/lib/kw/ask";
import { rememberCard, threadKey } from "@/lib/kw/ask-store";
import { cn } from "@/lib/utils";

export interface AskDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    context: AskContext;
    triggerRef?: RefObject<HTMLElement | null>;
    preview?: ReactNode;
}

/** The enlarged card with its chat below; the same size for every card. */
export function AskDialog({ open, onOpenChange, title, context, triggerRef, preview }: AskDialogProps) {
    const contentRef = useRef<HTMLDivElement>(null);
    const key = threadKey(context);
    useEffect(() => {
        if (open) rememberCard(key, { title, context, preview });
    });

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
                className="flex h-[min(960px,94dvh)] max-h-[94dvh] max-w-6xl flex-col gap-3 overflow-y-auto bg-white p-6"
            >
                <DialogHeader className="shrink-0 pr-8">
                    <DialogTitle className="text-lg font-semibold text-dis-navy">{title}</DialogTitle>
                    <DialogDescription className="sr-only">Ask the data agent about {title}</DialogDescription>
                </DialogHeader>
                {/* only to look at: a click on a bar here must not change the page behind */}
                <div onClickCapture={(e) => e.stopPropagation()} className={cn("flex shrink-0 flex-col gap-2 [&_[data-tip-footer]]:hidden", context.kind !== "kpi" && "h-[min(320px,38dvh)] min-h-[180px]")}>
                    {preview}
                </div>
                {open && <AskChat key={key} chatKey={key} context={context} className="min-h-[220px] flex-1" />}
            </DialogContent>
        </Dialog>
    );
}
