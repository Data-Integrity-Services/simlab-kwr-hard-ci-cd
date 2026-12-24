import { useRef, useState, type MouseEvent, type ReactNode } from "react";
import { MessageSquare } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { AskChat } from "@/components/kw/ask-chat";
import type { AskContext } from "@/lib/kw/ask";
import { dataAgentOn } from "@/lib/kw/env";

export function AskCard({
    title,
    context,
    children,
}: {
    title: string;
    context: AskContext;
    children: ReactNode;
}) {
    const [open, setOpen] = useState(false);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    if (!dataAgentOn) return <>{children}</>;

    const contextKey = [
        context.page,
        context.portfolio,
        context.property ?? "",
        context.month ?? "",
        context.period ?? "",
        context.metric ?? "",
        context.value ?? "",
        context.subtext ?? "",
    ].join("|");

    const onSurfaceClick = (e: MouseEvent<HTMLDivElement>) => {
        if (
            e.target instanceof Element &&
            e.target.closest("button, a, input, select, textarea, [role='button'], [role='menuitem'], [role='toolbar']")
        ) {
            return;
        }
        setOpen(true);
    };

    // Keep the trigger and Dialog as siblings so portal events never bubble back to the trigger.
    return (
        <>
            <div onClick={onSurfaceClick} className="group relative h-full cursor-pointer rounded-xl">
                {children}
                <button
                    ref={triggerRef}
                    type="button"
                    aria-label={`Open ${title} and ask about it`}
                    aria-haspopup="dialog"
                    aria-expanded={open}
                    onClick={() => setOpen(true)}
                    onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setOpen(true);
                        }
                    }}
                    className="absolute right-2.5 bottom-2.5 flex items-center gap-1 rounded-md border border-dis-border bg-white/95 px-2 py-0.5 text-xs font-medium text-dis-navy opacity-0 shadow-xs transition-opacity group-hover:opacity-100 hover:border-dis-accent focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                    <MessageSquare className="size-3" aria-hidden="true" />
                    Ask
                </button>
            </div>

            <Dialog open={open} onOpenChange={setOpen}>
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
                        e.preventDefault();
                        triggerRef.current?.focus();
                    }}
                    className="flex max-h-[90dvh] max-w-2xl flex-col gap-4 overflow-y-auto bg-dis-page p-5"
                >
                    <DialogHeader className="shrink-0 pr-8">
                        <DialogTitle className="text-base font-semibold text-dis-navy">{title}</DialogTitle>
                        <DialogDescription className="sr-only">
                            Ask the data agent about {title}
                        </DialogDescription>
                    </DialogHeader>
                    <div className="shrink-0">{children}</div>
                    {open && <AskChat key={contextKey} context={context} className="min-h-[14rem] flex-1" />}
                </DialogContent>
            </Dialog>
        </>
    );
}
