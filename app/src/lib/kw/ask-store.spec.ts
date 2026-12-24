import { afterEach, describe, expect, it, vi } from "vitest";
import type { AskInput, DataAgentAnswer } from "@microsoft/rayfin-connector-fabric-dataagent";
import { ask, clearThread, getChats, getThread, getUnread, rememberCard, stopThread, viewThread, type AskFn } from "@/lib/kw/ask-store";
import type { AskContext } from "@/lib/kw/ask";

const context: AskContext = {
    page: "Portfolio dashboard",
    pageId: "R1",
    portfolio: "Core Residential (CORE)",
    month: "2026-10-01",
    period: "YTD",
};

const cardContext: AskContext = { ...context, kind: "kpi", metric: "NOI", value: "$12.4M" };

let keySeq = 0;
const freshKey = (): string => `ask-store-spec|${++keySeq}`;

function makeAnswer(text: string): DataAgentAnswer {
    return { text, content: [{ type: "text", text }], isError: false };
}

function createDeferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((res) => {
        resolve = res;
    });
    return { promise, resolve };
}

/** An agent that answers when the test says so; the last signal is kept for abort checks. */
function controlledAgent() {
    const pending: Array<ReturnType<typeof createDeferred<DataAgentAnswer>>> = [];
    const signals: AbortSignal[] = [];
    const askFn: AskFn = vi.fn((input: AskInput) => {
        if (input.signal) signals.push(input.signal);
        const d = createDeferred<DataAgentAnswer>();
        pending.push(d);
        return d.promise;
    });
    return { askFn, pending, signals };
}

describe("ask-store", () => {
    afterEach(() => {
        getChats().forEach((c) => clearThread(c.key));
    });

    it("sets unread and lists the chat in getUnread() when the answer arrives with no viewer", async () => {
        const key = freshKey();
        const agent = controlledAgent();
        const done = ask(key, "Why?", context, agent.askFn);
        agent.pending[0].resolve(makeAnswer("Because rent rose."));
        await done;

        expect(getThread(key).unread).toBe(true);
        expect(getUnread()).toContain(key);
        expect(getThread(key).messages.at(-1)).toMatchObject({ role: "assistant", text: "Because rent rose." });
    });

    it("does not set unread when a viewer is looking at the chat", async () => {
        const key = freshKey();
        const agent = controlledAgent();
        const release = viewThread(key);
        const done = ask(key, "Why?", context, agent.askFn);
        agent.pending[0].resolve(makeAnswer("Watched answer."));
        await done;

        expect(getThread(key).unread).toBe(false);
        expect(getUnread()).not.toContain(key);

        release();
        expect(getUnread()).not.toContain(key);
    });

    it("never notifies when a run is stopped", async () => {
        const key = freshKey();
        const agent = controlledAgent();
        const done = ask(key, "Stop me", context, agent.askFn);
        stopThread(key);
        agent.pending[0].resolve(makeAnswer("Late after stop"));
        await done;

        expect(getThread(key).unread).toBe(false);
        expect(getUnread()).not.toContain(key);
        expect(getThread(key).messages.at(-1)).toMatchObject({ text: "Stopped.", isError: true });
    });

    it("runs two chats at the same time and keeps each answer in its own chat", async () => {
        const keyA = freshKey();
        const keyB = freshKey();
        const agent = controlledAgent();
        const doneA = ask(keyA, "Question A", context, agent.askFn);
        const doneB = ask(keyB, "Question B", context, agent.askFn);

        expect(getThread(keyA).isAsking).toBe(true);
        expect(getThread(keyB).isAsking).toBe(true);

        agent.pending[1].resolve(makeAnswer("Answer B"));
        await doneB;
        expect(getThread(keyB).messages.at(-1)).toMatchObject({ text: "Answer B" });
        expect(getThread(keyA).isAsking).toBe(true);

        agent.pending[0].resolve(makeAnswer("Answer A"));
        await doneA;
        expect(getThread(keyA).messages.at(-1)).toMatchObject({ text: "Answer A" });
        expect(getThread(keyB).messages.at(-1)).toMatchObject({ text: "Answer B" });
    });

    it("lists chats newest question first, with the card title or the first question, and leaves out empty chats", async () => {
        const cardKey = freshKey();
        const freeKey = freshKey();
        const emptyKey = freshKey();
        rememberCard(cardKey, { title: "NOI card", context: cardContext });
        const agent = controlledAgent();

        const first = ask(cardKey, "Card question", cardContext, agent.askFn);
        agent.pending[0].resolve(makeAnswer("Card answer"));
        await first;

        const second = ask(freeKey, "Free question", context, agent.askFn);
        agent.pending[1].resolve(makeAnswer("Free answer"));
        await second;

        const list = getChats().filter((c) => c.key === cardKey || c.key === freeKey);
        expect(list.map((c) => [c.key, c.title])).toEqual([
            [freeKey, "Free question"],
            [cardKey, "NOI card"],
        ]);
        expect(getChats().some((c) => c.key === emptyKey)).toBe(false);

        // asking the card again makes it the newest chat again
        const third = ask(cardKey, "Another card question", cardContext, agent.askFn);
        agent.pending[2].resolve(makeAnswer("Another card answer"));
        await third;

        const ordered = getChats().filter((c) => c.key === cardKey || c.key === freeKey);
        expect(ordered.map((c) => c.key)).toEqual([cardKey, freeKey]);
    });

    it("clearThread aborts the run and a late answer is ignored", async () => {
        const key = freshKey();
        const agent = controlledAgent();
        const done = ask(key, "Clear me", context, agent.askFn);

        clearThread(key);
        expect(agent.signals[0].aborted).toBe(true);
        expect(getThread(key).messages).toEqual([]);

        agent.pending[0].resolve(makeAnswer("Too late"));
        await done;

        expect(getThread(key).messages).toEqual([]);
        expect(getThread(key).isAsking).toBe(false);
        expect(getUnread()).not.toContain(key);
    });
});

describe("chats after a page reload", () => {
    afterEach(() => sessionStorage.clear());

    /** A new copy of the module is what a reload gives. */
    async function reload(user: string) {
        vi.resetModules();
        const store = await import("@/lib/kw/ask-store");
        store.restoreChats(user);
        return store;
    }

    it("brings back the chats with their card, order and open chat, and keeps new ids unique", async () => {
        const { askFn } = controlledAgent();
        const before = await reload("user-1");
        before.rememberCard("card|NOI", { title: "NOI card", context: cardContext, preview: "drawing" });
        await before.ask("card|NOI", "Why?", cardContext, vi.fn().mockResolvedValue(makeAnswer("Because.")));
        await before.ask("chat|free", "Free question", context, vi.fn().mockResolvedValue(makeAnswer("Free answer.")));
        before.openChat("card|NOI");

        const after = await reload("user-1");
        expect(after.getChats().map((c) => c.title)).toEqual(["Free question", "NOI card"]);
        expect(after.getThread("card|NOI").messages.map((m) => m.text)).toEqual(["Why?", "Because."]);
        expect(after.getCard("card|NOI")).toEqual({ title: "NOI card", context: cardContext });
        expect(after.getActiveChat()).toBe("card|NOI");
        expect(after.getUnread()).toEqual(expect.arrayContaining(["card|NOI", "chat|free"]));

        void after.ask("card|NOI", "And now?", cardContext, askFn);
        const ids = after.getThread("card|NOI").messages.map((m) => m.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(askFn).toHaveBeenCalledWith(expect.objectContaining({ history: [{ role: "user", content: "Why?" }, { role: "assistant", content: "Because." }] }));
    });

    it("says that a running question was stopped by the reload", async () => {
        const { askFn } = controlledAgent();
        const before = await reload("user-1");
        void before.ask("chat|a", "Slow question", context, askFn);

        const after = await reload("user-1");
        const thread = after.getThread("chat|a");
        expect(thread.isAsking).toBe(false);
        expect(thread.messages[0]).toMatchObject({ text: "Slow question", failed: true });
        expect(thread.messages[1]).toMatchObject({ isError: true, text: "The page was reloaded before the answer was ready." });
    });

    it("never shows the chats of another user, and saves nothing without a user", async () => {
        const first = await reload("user-1");
        await first.ask("chat|a", "Private", context, vi.fn().mockResolvedValue(makeAnswer("Secret")));
        first.restoreChats("user-2");
        expect(first.getChats()).toEqual([]);
        expect(sessionStorage.getItem("kw-ask-chats")).toBeNull();

        vi.resetModules();
        const noUser = await import("@/lib/kw/ask-store");
        await noUser.ask("chat|b", "Hi", context, vi.fn().mockResolvedValue(makeAnswer("Hello")));
        expect(sessionStorage.getItem("kw-ask-chats")).toBeNull();
    });

    it("forgets a cleared chat and works when the browser refuses storage", async () => {
        const before = await reload("user-1");
        await before.ask("chat|a", "Hi", context, vi.fn().mockResolvedValue(makeAnswer("Hello")));
        before.clearThread("chat|a");
        const after = await reload("user-1");
        expect(after.getChats()).toEqual([]);

        const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
            throw new Error("QuotaExceededError");
        });
        await after.ask("chat|c", "Hi", context, vi.fn().mockResolvedValue(makeAnswer("Hello")));
        expect(after.getChats()).toHaveLength(1);
        setItem.mockRestore();
    });
});
