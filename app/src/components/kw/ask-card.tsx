import { useRef, useState, type MouseEvent, type ReactNode } from "react";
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
