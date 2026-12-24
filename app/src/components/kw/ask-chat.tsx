import { Fragment, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AskAnswer } from "@/components/kw/ask-answer";
import { useAsk } from "@/hooks/use-ask";
import { askScope, safeHttpsUrl, suggestedQuestions, type AskContext } from "@/lib/kw/ask";
import { cn } from "@/lib/utils";

/** Marks where the filters changed inside a saved chat. */
const ScopeNote = ({ children }: { children: ReactNode }) => <p className="self-center text-xs text-dis-muted-text">{children}</p>;

export function AskChat({
    chatKey,
    context,
    suggestions,
    className,
    disabled = false,
    disabledMessage,
}: {
    chatKey: string;
    context: AskContext;
    suggestions?: readonly string[];
    className?: string;
    disabled?: boolean;
    disabledMessage?: string;
}) {
    const [draft, setDraft] = useState("");
    const { messages, isAsking, status, send, stop, reset } = useAsk(chatKey, context);
    const endRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);

    useEffect(() => {
        endRef.current?.scrollIntoView?.({ block: "end" });
    }, [messages, isAsking]);

    const submit = () => {
        const text = draft.trim();
        if (disabled || !text || isAsking) return;
        setDraft("");
        void send(text);
    };

    const onSubmit = (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        submit();
    };

    const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (!disabled && !isAsking && draft.trim()) submit();
        }
    };

    const scope = askScope(context);
    const lastScope = messages.filter((m) => m.role === "user").at(-1)?.scope;
    const starterQuestions = suggestions ?? suggestedQuestions(context);

    return (
        <div className={cn("flex min-h-0 flex-col gap-3", className)}>
            <div
                role="log"
                aria-live="polite"
                aria-label="Conversation"
                className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1"
            >
                {messages.length === 0 && (
                    <div className="flex flex-col gap-2 py-2">
                        <p className="text-xs font-medium text-dis-muted-text">Suggested questions</p>
                        <div className="flex flex-col items-start gap-2">
                            {starterQuestions.map((q) => (
                                <button
                                    key={q}
                                    type="button"
                                    disabled={disabled}
                                    onClick={() => {
                                        if (disabled) return;
                                        inputRef.current?.focus();
                                        void send(q);
                                    }}
                                    className="rounded-lg border border-dis-border bg-white px-3 py-2 text-left text-sm text-dis-navy transition-colors hover:border-dis-accent hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    {q}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {messages.map((msg, index) => {
                    if (msg.role === "user") {
                        const before = messages.slice(0, index).filter((m) => m.role === "user").at(-1);
                        return (
                            <Fragment key={msg.id}>
                                {before && before.scope !== msg.scope && <ScopeNote>{msg.scope}</ScopeNote>}
                                <div className="self-end max-w-[85%] rounded-lg bg-dis-navy px-3.5 py-2 text-sm text-white">
                                    <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                                </div>
                            </Fragment>
                        );
                    }

                    const retryQuestion =
                        msg.isError && index > 0 && messages[index - 1].role === "user"
                            ? messages[index - 1].text
                            : undefined;
                    const deepLink = !msg.isError ? safeHttpsUrl(msg.deepLinkUrl) : undefined;

                    return (
                        <div
                            key={msg.id}
                            className={cn(
                                "self-start max-w-full sm:max-w-[85%] rounded-lg border px-3.5 py-2 text-sm",
                                msg.isError
                                    ? "border-unfavourable/40 bg-red-50 text-unfavourable"
                                    : "border-dis-border bg-white text-foreground",
                            )}
                        >
                            {msg.isError ? <p className="whitespace-pre-wrap break-words">{msg.text}</p> : <AskAnswer text={msg.text} />}
                            {retryQuestion !== undefined && (
                                <div className="mt-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="xs"
                                        disabled={disabled || isAsking}
                                        onClick={() => {
                                            if (disabled) return;
                                            inputRef.current?.focus();
                                            void send(retryQuestion);
                                        }}
                                    >
                                        Try again
                                    </Button>
                                </div>
                            )}
                            {deepLink && (
                                <div className="mt-2">
                                    <a
                                        href={deepLink}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 text-xs font-medium text-dis-accent hover:underline"
                                    >
                                        Open in Fabric
                                        <ExternalLink className="size-3" aria-hidden />
                                    </a>
                                </div>
                            )}
                        </div>
                    );
                })}

                {!disabled && lastScope !== undefined && lastScope !== scope && <ScopeNote>The answers above are for {lastScope}</ScopeNote>}

                {disabled && disabledMessage && (
                    <p role="status" className="text-xs text-dis-muted-text">
                        {disabledMessage}
                    </p>
                )}

                {isAsking && (
                    <div role="status" className="flex items-center gap-2 self-start text-xs text-dis-muted-text">
                        <Loader2 className="size-3.5 animate-spin" aria-hidden />
                        <span>{status ?? "Asking the data agent…"}</span>
                    </div>
                )}

                <div ref={endRef} />
            </div>

            <form onSubmit={onSubmit} className="shrink-0 border-t border-dis-border pt-3">
                <div className="flex items-end gap-2">
                    <textarea
                        ref={inputRef}
                        aria-label="Ask a question"
                        rows={1}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={onKeyDown}
                        placeholder="Ask a question about the data…"
                        className="field-sizing-content max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-lg border border-input bg-white px-3 py-2.5 text-sm text-foreground placeholder:text-dis-muted-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <div className="flex items-center gap-1.5">
                        {messages.length > 0 && !isAsking && (
                            <Button
                                type="button"
                                variant="ghost"
                                className="h-11"
                                onClick={() => {
                                    reset();
                                    inputRef.current?.focus();
                                }}
                            >
                                Clear
                            </Button>
                        )}
                        {isAsking ? (
                            <Button
                                type="button"
                                variant="outline"
                                className="h-11 px-5"
                                onClick={() => {
                                    stop();
                                    inputRef.current?.focus();
                                }}
                            >
                                Stop
                            </Button>
                        ) : (
                            <Button type="submit" className="h-11 bg-[var(--brand-yellow)] px-5 text-dis-navy hover:bg-[var(--brand-yellow)]/85" disabled={disabled || !draft.trim()}>
                                Send
                            </Button>
                        )}
                    </div>
                </div>
                <p className="mt-2 text-xs text-dis-muted-text">
                    Answers are written by AI. Check important numbers on the pages.
                </p>
            </form>
        </div>
    );
}
