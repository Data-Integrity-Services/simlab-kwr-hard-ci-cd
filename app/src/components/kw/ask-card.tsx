import { useRef, useState, type ReactNode } from "react";
import { MessageSquare } from "lucide-react";
import { AskDialog } from "@/components/kw/ask-dialog";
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
    if (!dataAgentOn) return <>{children}</>;

    // Keep the trigger and Dialog as siblings so portal events never bubble back to the trigger.
    return (
        <>
            <div className="h-full rounded-xl">
                {children}
                <div className="flex justify-end pt-1">
                    <button
                        ref={triggerRef}
                        type="button"
                        aria-label={`Ask AI: ${title}`}
                        aria-haspopup="dialog"
                        aria-expanded={open}
                        onClick={() => setOpen(true)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setOpen(true);
                            }
                        }}
                        className="flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-dis-muted-text transition-colors hover:bg-secondary hover:text-dis-navy focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                        <MessageSquare className="size-3.5" aria-hidden />
                        Ask AI
                    </button>
                </div>
            </div>

            <AskDialog
                open={open}
                onOpenChange={setOpen}
                title={title}
                context={context}
                triggerRef={triggerRef}
                preview={children}
            />
        </>
    );
}
