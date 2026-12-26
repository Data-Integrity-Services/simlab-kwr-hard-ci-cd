import { useContext, useEffect, useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { AiIcon } from "@/components/kw/ai-icon";
import { AskDialog } from "@/components/kw/ask-dialog";
import { AuthContext } from "@/hooks/auth.context";
import { getCard, getThread, getUnread, markRead, openChat, restoreChats, subscribe } from "@/lib/kw/ask-store";
import { PAGE_TITLE } from "@/lib/kw/constants";
import { useFilters } from "@/lib/kw/filters";
import { cn } from "@/lib/utils";

/** "Your AI answer is ready" for chats that were closed while the agent worked; a press opens the page and the card's chat again. */
export function AskHost() {
    const { page, setPage } = useFilters();
    const unread = useSyncExternalStore(subscribe, getUnread);
    const [openKey, setOpenKey] = useState<string | null>(null);
    const user = useContext(AuthContext)?.session?.user?.id;
    useEffect(() => {
        if (user) restoreChats(user);
    }, [user]);
    const card = openKey === null ? undefined : getCard(openKey);

    const open = (key: string) => {
        // after a reload the card itself is gone: its chat opens on Ask the data
        const saved = getCard(key);
        const target = saved?.preview ? saved : undefined;
        markRead(key);
        if (!target) openChat(key);
        setPage(target?.context.pageId ?? "ASK");
        setOpenKey(target ? key : null);
    };

    return (
        <>
            {/* above the chat on Ask the data, where the question box is at the bottom */}
            <div role="status" aria-label="AI answers" className={cn("pointer-events-none fixed right-4 z-40 flex w-80 flex-col gap-2", page === "ASK" ? "top-29" : "bottom-4")}>
                {unread.map((key) => {
                    const view = getCard(key);
                    const failed = getThread(key).messages.at(-1)?.isError;
                    return (
                        <div key={key} className="pointer-events-auto flex items-start rounded-xl border border-dis-border bg-white shadow-lg">
                            <button
                                type="button"
                                onClick={() => open(key)}
                                className="flex min-w-0 flex-1 items-start gap-3 rounded-xl p-3 text-left hover:bg-secondary/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                            >
                                <AiIcon className="mt-0.5 size-4 shrink-0 text-dis-navy" aria-hidden />
                                <span className="min-w-0">
                                    <span className="block text-sm font-semibold text-dis-navy">{failed ? "The AI could not answer" : "Your AI answer is ready"}</span>
                                    <span className="block truncate text-xs text-dis-muted-text">
                                        {view ? `${view.title} · ${view.context.page}` : PAGE_TITLE.ASK}
                                    </span>
                                </span>
                            </button>
                            <button
                                type="button"
                                aria-label="Dismiss"
                                onClick={() => markRead(key)}
                                className="m-2 rounded-md p-1 text-dis-muted-text hover:bg-secondary hover:text-dis-navy focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                            >
                                <X className="size-3.5" aria-hidden />
                            </button>
                        </div>
                    );
                })}
            </div>
            {card && <AskDialog open onOpenChange={() => setOpenKey(null)} {...card} />}
        </>
    );
}
