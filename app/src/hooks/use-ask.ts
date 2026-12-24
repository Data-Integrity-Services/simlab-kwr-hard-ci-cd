import { useCallback, useEffect, useRef, useState } from "react";
import type { AskInput, DataAgentAnswer, DataAgentProgress } from "@microsoft/rayfin-connector-fabric-dataagent";
import { getRayfinClient } from "@/lib/rayfin-client";
import { askErrorMessage, buildQuestion, toHistory, type AskContext, type AskMessage } from "@/lib/kw/ask";

export type AskFn = (input: AskInput) => Promise<DataAgentAnswer>;

export interface UseAskResult {
    messages: AskMessage[];
    isAsking: boolean;
    status: string | null;
    send: (text: string) => Promise<void>;
    stop: () => void;
    reset: () => void;
}

const defaultAsk: AskFn = (input) => getRayfinClient().connectors.kwagent.ask(input);

function formatProgressStatus(progress: DataAgentProgress): string {
    const message = progress.statusMessage?.trim();
    if (message) return message;
    switch (progress.status) {
        case "working":
            return "Working on your question…";
        case "input_required":
            return "Waiting for input…";
        case "completed":
            return "Finishing answer…";
        case "failed":
            return "Request failed…";
        case "cancelled":
            return "Cancelling…";
    }
}

export function useAsk(context: AskContext, askFn?: AskFn): UseAskResult {
    const [messages, setMessages] = useState<AskMessage[]>([]);
    const [isAsking, setIsAsking] = useState(false);
    const [status, setStatus] = useState<string | null>(null);

    const messagesRef = useRef<AskMessage[]>([]);
    const inFlightRef = useRef<{ id: number; userMsgId: string; controller: AbortController } | null>(null);
    const runIdRef = useRef(0);
    const msgSeqRef = useRef(0);
    const mountedRef = useRef(true);

    const nextId = useCallback(() => {
        msgSeqRef.current += 1;
        return String(msgSeqRef.current);
    }, []);

    const setMessagesSynced = useCallback((updater: (prev: AskMessage[]) => AskMessage[]) => {
        const next = updater(messagesRef.current);
        messagesRef.current = next;
        setMessages(next);
    }, []);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            runIdRef.current += 1;
            inFlightRef.current?.controller.abort();
            inFlightRef.current = null;
        };
    }, []);

    const send = useCallback(
        async (rawText: string) => {
            const trimmed = rawText.trim();
            if (!mountedRef.current || !trimmed || inFlightRef.current !== null) return;

            const history = toHistory(messagesRef.current);
            const userMsgId = nextId();
            setMessagesSynced((prev) => [...prev, { id: userMsgId, role: "user", text: trimmed }]);

            const controller = new AbortController();
            const runId = ++runIdRef.current;
            inFlightRef.current = { id: runId, userMsgId, controller };
            setIsAsking(true);
            setStatus("Asking the data agent…");

            try {
                const answer = await (askFn ?? defaultAsk)({
                    question: buildQuestion(trimmed, context),
                    history,
                    signal: controller.signal,
                    onProgress: (progress) => {
                        if (!mountedRef.current || inFlightRef.current?.id !== runId) return;
                        setStatus(formatProgressStatus(progress));
                    },
                });

                if (!mountedRef.current || inFlightRef.current?.id !== runId) return;
                inFlightRef.current = null;
                setIsAsking(false);
                setStatus(null);

                if (answer.isError) {
                    const reply = answer.text.trim() || "The data agent could not answer that question. Please try again.";
                    setMessagesSynced((prev) => [
                        ...prev.map((m) => (m.id === userMsgId ? { ...m, failed: true } : m)),
                        { id: nextId(), role: "assistant", text: reply, isError: true },
                    ]);
                    return;
                }

                const reply = answer.text.trim() || "No answer was returned.";
                setMessagesSynced((prev) => [
                    ...prev,
                    {
                        id: nextId(),
                        role: "assistant",
                        text: reply,
                        ...(answer.deepLinkUrl ? { deepLinkUrl: answer.deepLinkUrl } : {}),
                    },
                ]);
            } catch (err) {
                if (!mountedRef.current || inFlightRef.current?.id !== runId) return;
                inFlightRef.current = null;
                setIsAsking(false);
                setStatus(null);

                setMessagesSynced((prev) => [
                    ...prev.map((m) => (m.id === userMsgId ? { ...m, failed: true } : m)),
                    { id: nextId(), role: "assistant", text: askErrorMessage(err), isError: true },
                ]);
            }
        },
        [context, askFn, nextId, setMessagesSynced],
    );

    const stop = useCallback(() => {
        if (!inFlightRef.current) return;
        const { controller, userMsgId } = inFlightRef.current;
        inFlightRef.current = null;
        runIdRef.current += 1;
        controller.abort();

        setIsAsking(false);
        setStatus(null);
        setMessagesSynced((prev) => [
            ...prev.map((m) => (m.id === userMsgId ? { ...m, failed: true } : m)),
            { id: nextId(), role: "assistant", text: "Stopped.", isError: true },
        ]);
    }, [nextId, setMessagesSynced]);

    const reset = useCallback(() => {
        if (inFlightRef.current) {
            const { controller } = inFlightRef.current;
            inFlightRef.current = null;
            runIdRef.current += 1;
            controller.abort();
        }
        setMessagesSynced(() => []);
        setIsAsking(false);
        setStatus(null);
    }, [setMessagesSynced]);

    return { messages, isAsking, status, send, stop, reset };
}
