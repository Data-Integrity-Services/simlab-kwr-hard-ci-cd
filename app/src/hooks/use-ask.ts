import { useCallback, useEffect, useSyncExternalStore } from "react";
import { getRayfinClient } from "@/lib/rayfin-client";
import type { AskContext, AskMessage } from "@/lib/kw/ask";
import { ask, clearThread, getThread, stopThread, subscribe, viewThread, type AskFn } from "@/lib/kw/ask-store";

export type { AskFn };

export interface UseAskResult {
    messages: AskMessage[];
    isAsking: boolean;
    status: string | null;
    send: (text: string) => Promise<void>;
    stop: () => void;
    reset: () => void;
}

const defaultAsk: AskFn = (input) => getRayfinClient().connectors.kwagent.ask(input);

/** The chat with this key. It goes on in the background when the component is gone. */
export function useAsk(key: string, context: AskContext, askFn: AskFn = defaultAsk): UseAskResult {
    const { messages, isAsking, status } = useSyncExternalStore(subscribe, () => getThread(key));
    useEffect(() => viewThread(key), [key]);
    const send = useCallback((text: string) => ask(key, text, context, askFn), [key, context, askFn]);
    const stop = useCallback(() => stopThread(key), [key]);
    const reset = useCallback(() => clearThread(key), [key]);
    return { messages, isAsking, status, send, stop, reset };
}
