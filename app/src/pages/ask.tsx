import { useSyncExternalStore } from "react";
import { Loader2, Plus } from "lucide-react";
import { AskChat } from "@/components/kw/ask-chat";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAskContext } from "@/hooks/use-ask-context";
import { getActiveChat, getCard, getChats, newChat, openChat, subscribe } from "@/lib/kw/ask-store";
import { PAGE_TITLE } from "@/lib/kw/constants";
import { useFilters } from "@/lib/kw/filters";
import { cn } from "@/lib/utils";

function LastChats({ active }: { active: string }) {
    const chats = useSyncExternalStore(subscribe, getChats);
    return (
        <Card className="min-h-0 gap-2 py-4 shadow-none max-lg:max-h-52 lg:w-72 lg:shrink-0">
            <div className="flex items-center justify-between gap-2 px-4">
                <h2 className="text-sm font-semibold text-dis-navy">Last chats</h2>
                <Button type="button" variant="ghost" size="xs" onClick={newChat}>
                    <Plus className="size-3.5" aria-hidden />
                    New chat
                </Button>
            </div>
            {chats.length === 0 ? (
                <p className="px-4 text-xs text-dis-muted-text">No chats yet. Chats from the cards appear here too.</p>
            ) : (
                <ul className="min-h-0 flex-1 overflow-y-auto px-2" aria-label="Last chats">
                    {chats.map((c) => (
                        <li key={c.key}>
                            <button
                                type="button"
                                aria-current={c.key === active || undefined}
                                onClick={() => openChat(c.key)}
                                className={cn(
                                    "flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-secondary/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                                    c.key === active && "bg-secondary",
                                )}
                            >
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-medium text-dis-navy">{c.title}</span>
                                    <span className="block truncate text-xs text-dis-muted-text">{[c.page, c.scope].filter(Boolean).join(" · ")}</span>
                                </span>
                                {c.isAsking && <Loader2 className="size-3.5 shrink-0 animate-spin text-dis-muted-text" aria-label="Working" />}
                                {c.unread && <span className="size-2 shrink-0 rounded-full bg-env-dev" role="img" aria-label="New answer" />}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </Card>
    );
}

/** Free questions, and every chat started from a card, to go on with. A card's chat keeps the filters and data of that card. */
export function Ask() {
    const { filters, listsError } = useFilters();
    const pageContext = useAskContext({ pageId: "ASK", kind: "page" });
    const active = useSyncExternalStore(subscribe, getActiveChat);
    const card = getCard(active);

    return (
        <div className="flex min-h-0 flex-1 flex-col gap-4 px-6 py-4">
            <h1 className="text-2xl font-semibold text-dis-navy">{PAGE_TITLE.ASK}</h1>
            <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
                <LastChats active={active} />
                <Card className="min-h-0 min-w-0 flex-1 py-4 shadow-none">
                    <CardContent className="flex min-h-0 flex-1 flex-col gap-3">
                        {card && <h2 className="shrink-0 text-base font-semibold text-dis-navy">{card.title}</h2>}
                        <AskChat
                            key={active}
                            chatKey={active}
                            context={card?.context ?? pageContext}
                            disabled={!card && filters.month === null && !listsError}
                            disabledMessage="Loading reporting month…"
                            className="min-h-0 flex-1"
                        />
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
