import type { ReactNode } from "react";
import type { AskInput, DataAgentAnswer, DataAgentProgress } from "@microsoft/rayfin-connector-fabric-dataagent";
import { askErrorMessage, askScope, buildQuestion, toHistory, type AskContext, type AskMessage } from "@/lib/kw/ask";

export type AskFn = (input: AskInput) => Promise<DataAgentAnswer>;

export interface AskThread {
    messages: AskMessage[];
    isAsking: boolean;
    status: string | null;
    /** Answered while nobody was looking at the chat. */
    unread: boolean;
    /** Order of the last question. */
    asked: number;
}

/** A line in the list of last chats. */
export interface ChatItem {
    key: string;
    title: string;
    page?: string;
    scope?: string;
    isAsking: boolean;
    unread: boolean;
}

/** What is needed to open a card's pop-up again from a notification. */
export interface AskCardView {
    title: string;
    context: AskContext;
    preview?: ReactNode;
}

/** Chats live here and not in a component, so they go on when a pop-up closes. In memory only: a page reload clears them. */
const EMPTY: AskThread = { messages: [], isAsking: false, status: null, unread: false, asked: 0 };
const threads = new Map<string, AskThread>();
const running = new Map<string, { userMsgId: string; controller: AbortController }>();
const viewers = new Map<string, number>();
const cards = new Map<string, AskCardView>();
const listeners = new Set<() => void>();
let unread: string[] = [];
let chats: ChatItem[] = [];
let seq = 0;
/** The chat shown on the Ask the data page. */
let active = "chat|0";

const nextId = () => String(++seq);

export const threadKey = (c: AskContext): string => [c.pageId ?? c.page, c.kind, c.metric ?? c.card].filter(Boolean).join("|");
export const getThread = (key: string): AskThread => threads.get(key) ?? EMPTY;
export const getChats = (): ChatItem[] => chats;
export const getActiveChat = (): string => active;
export const getUnread = (): string[] => unread;
export const getCard = (key: string): AskCardView | undefined => cards.get(key);
export const rememberCard = (key: string, card: AskCardView): void => void cards.set(key, card);

export function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => void listeners.delete(listener);
}

const notify = () => listeners.forEach((l) => l());

function update(key: string, change: Partial<AskThread>): void {
    const next = { ...getThread(key), ...change };
    threads.set(key, next);
    if (next.unread !== unread.includes(key)) unread = next.unread ? [...unread, key] : unread.filter((k) => k !== key);
    chats = [...threads]
        .filter(([, t]) => t.messages.length > 0)
        .sort(([, a], [, b]) => b.asked - a.asked)
        .map(([k, t]) => {
            const card = cards.get(k), questions = t.messages.filter((m) => m.role === "user");
            return { key: k, title: card?.title ?? questions[0].text, page: card?.context.page, scope: questions[questions.length - 1].scope, isAsking: t.isAsking, unread: t.unread };
        });
    notify();
}

export function openChat(key: string): void {
    active = key;
    notify();
}
export const newChat = (): void => openChat(`chat|${nextId()}`);

export const markRead = (key: string): void => {
    if (getThread(key).unread) update(key, { unread: false });
};

/** Call while a chat is on screen: its answers need no notification. */
export function viewThread(key: string): () => void {
    viewers.set(key, (viewers.get(key) ?? 0) + 1);
    markRead(key);
    return () => void viewers.set(key, (viewers.get(key) ?? 1) - 1);
}

function progressText({ status, statusMessage }: DataAgentProgress): string {
    const message = statusMessage?.trim();
    if (message) return message;
    switch (status) {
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

/** Ends the running question with a reply; an error reply marks the question as failed, so it stays out of the history. */
function finish(key: string, userMsgId: string, reply: Omit<AskMessage, "id" | "role">, tell: boolean): void {
    running.delete(key);
    const messages = getThread(key).messages.map((m) => (reply.isError && m.id === userMsgId ? { ...m, failed: true } : m));
    update(key, {
        messages: [...messages, { id: nextId(), role: "assistant", ...reply }],
        isAsking: false,
        status: null,
        unread: tell && !viewers.get(key),
    });
}

export async function ask(key: string, rawText: string, context: AskContext, askFn: AskFn): Promise<void> {
    const text = rawText.trim();
    if (!text || running.has(key)) return;

    const history = toHistory(getThread(key).messages);
    const run = { userMsgId: nextId(), controller: new AbortController() };
    const current = () => running.get(key) === run;
    running.set(key, run);
    update(key, {
        messages: [...getThread(key).messages, { id: run.userMsgId, role: "user", text, scope: askScope(context) }],
        isAsking: true,
        asked: seq,
        status: "Asking the data agent…",
    });

    try {
        const answer = await askFn({
            question: buildQuestion(text, context),
            history,
            signal: run.controller.signal,
            onProgress: (p) => {
                if (current()) update(key, { status: progressText(p) });
            },
        });
        if (!current()) return;
        const reply = answer.text.trim();
        if (answer.isError) finish(key, run.userMsgId, { text: reply || "The data agent could not answer that question. Please try again.", isError: true }, true);
        else finish(key, run.userMsgId, { text: reply || "No answer was returned.", ...(answer.deepLinkUrl ? { deepLinkUrl: answer.deepLinkUrl } : {}) }, true);
    } catch (err) {
        if (current()) finish(key, run.userMsgId, { text: askErrorMessage(err), isError: true }, true);
    }
}

export function stopThread(key: string): void {
    const run = running.get(key);
    if (!run) return;
    finish(key, run.userMsgId, { text: "Stopped.", isError: true }, false);
    run.controller.abort();
}

export function clearThread(key: string): void {
    const run = running.get(key);
    running.delete(key);
    run?.controller.abort();
    update(key, EMPTY);
}
