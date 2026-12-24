import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import {
    FabricDataAgentError,
    type AskInput,
    type DataAgentAnswer,
} from "@microsoft/rayfin-connector-fabric-dataagent";
import { useAsk } from "@/hooks/use-ask";
import type { AskContext } from "@/lib/kw/ask";

const mockClientAsk = vi.hoisted(() => vi.fn());

vi.mock("@/lib/rayfin-client", () => ({
    getRayfinClient: () => ({
        connectors: {
            kwagent: {
                ask: mockClientAsk,
            },
        },
    }),
}));

const baseContext: AskContext = {
    page: "Portfolio dashboard",
    portfolio: "Core Residential (CORE)",
    property: "Alder Court (P01)",
    month: "2026-10-01",
    period: "YTD",
    metric: "NOI",
    value: "$12.4M",
};

function makeAnswer(text: string, overrides: Partial<DataAgentAnswer> = {}): DataAgentAnswer {
    return {
        text,
        content: [{ type: "text", text }],
        isError: false,
        ...overrides,
    };
}

function createDeferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

describe("useAsk", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("uses the default kwagent connector, updates progress, and stores user text", async () => {
        const deferred = createDeferred<DataAgentAnswer>();
        let capturedInput: AskInput | undefined;
        mockClientAsk.mockImplementation((input: AskInput) => {
            capturedInput = input;
            return deferred.promise;
        });

        const { result } = renderHook(() => useAsk(baseContext));

        let sendPromise!: Promise<void>;
        act(() => {
            sendPromise = result.current.send("  Why did NOI increase?  ");
        });

        expect(mockClientAsk).toHaveBeenCalledTimes(1);
        expect(result.current.isAsking).toBe(true);
        expect(result.current.status).toBe("Asking the data agent…");
        expect(result.current.messages).toEqual([
            { id: "1", role: "user", text: "Why did NOI increase?" },
        ]);
        expect(capturedInput?.question).toContain("Page: Portfolio dashboard");
        expect(capturedInput?.question).toContain("Question: Why did NOI increase?");
        expect(capturedInput?.history).toEqual([]);

        act(() => {
            capturedInput?.onProgress?.({
                taskId: "t-1",
                status: "working",
                statusMessage: "Querying semantic model…",
                elapsedMs: 400,
                attempt: 1,
            });
        });
        expect(result.current.status).toBe("Querying semantic model…");

        act(() => {
            capturedInput?.onProgress?.({
                taskId: "t-1",
                status: "working",
                elapsedMs: 800,
                attempt: 2,
            });
        });
        expect(result.current.status).toBe("Working on your question…");

        await act(async () => {
            deferred.resolve(makeAnswer("Rent growth drove the gain.", { deepLinkUrl: "https://app.fabric.microsoft.com/r/1" }));
            await sendPromise;
        });

        expect(result.current.isAsking).toBe(false);
        expect(result.current.status).toBeNull();
        expect(result.current.messages).toEqual([
            { id: "1", role: "user", text: "Why did NOI increase?" },
            {
                id: "2",
                role: "assistant",
                text: "Rent growth drove the gain.",
                deepLinkUrl: "https://app.fabric.microsoft.com/r/1",
            },
        ]);
    });

    it("enforces one question at a time and ignores blank input", async () => {
        const deferred = createDeferred<DataAgentAnswer>();
        const askFn = vi.fn().mockReturnValue(deferred.promise);
        const { result } = renderHook(() => useAsk(baseContext, askFn));

        await act(async () => {
            await result.current.send("   ");
        });
        expect(askFn).not.toHaveBeenCalled();

        let firstSend!: Promise<void>;
        act(() => {
            firstSend = result.current.send("First question");
        });
        await act(async () => {
            await result.current.send("Second question");
        });

        expect(askFn).toHaveBeenCalledTimes(1);
        expect(result.current.messages).toHaveLength(1);

        await act(async () => {
            deferred.resolve(makeAnswer("First answer"));
            await firstSend;
        });
    });

    it("caps history sent to the agent at 6 earlier turns after 4 successful turns", async () => {
        const inputs: AskInput[] = [];
        const askFn = vi.fn(async (input: AskInput) => {
            inputs.push(input);
            return makeAnswer(`Answer ${inputs.length}`);
        });

        const { result } = renderHook(() => useAsk(baseContext, askFn));

        for (let i = 1; i <= 5; i += 1) {
            await act(async () => {
                await result.current.send(`Question ${i}`);
            });
        }

        expect(inputs[4].history).toEqual([
            { role: "user", content: "Question 2" },
            { role: "assistant", content: "Answer 2" },
            { role: "user", content: "Question 3" },
            { role: "assistant", content: "Answer 3" },
            { role: "user", content: "Question 4" },
            { role: "assistant", content: "Answer 4" },
        ]);
    });

    it("marks rejected and isError turns as failed, allows retry, and excludes them from history", async () => {
        const askFn = vi
            .fn()
            .mockRejectedValueOnce(new FabricDataAgentError("DATA_AGENT_TIMEOUT", "RAW_TIMEOUT_DETAIL"))
            .mockResolvedValueOnce(makeAnswer("Model error detail", { isError: true }))
            .mockResolvedValueOnce(makeAnswer("Successful answer"))
            .mockResolvedValueOnce(makeAnswer("Follow-up answer"));

        const { result } = renderHook(() => useAsk(baseContext, askFn));

        await act(async () => {
            await result.current.send("Q1");
        });
        expect(result.current.messages[0]).toMatchObject({ role: "user", text: "Q1", failed: true });
        expect(result.current.messages[1]).toMatchObject({
            role: "assistant",
            text: "The question timed out before an answer was ready. Try a narrower question or try again.",
            isError: true,
        });
        expect(result.current.messages[1].text).not.toContain("RAW_TIMEOUT_DETAIL");

        await act(async () => {
            await result.current.send("Q1");
        });
        expect(askFn.mock.calls[1][0].history).toEqual([]);
        expect(result.current.messages[2]).toMatchObject({ role: "user", text: "Q1", failed: true });
        expect(result.current.messages[3]).toMatchObject({ role: "assistant", text: "Model error detail", isError: true });

        await act(async () => {
            await result.current.send("Q1");
        });
        expect(askFn.mock.calls[2][0].history).toEqual([]);

        await act(async () => {
            await result.current.send("Q2");
        });
        expect(askFn.mock.calls[3][0].history).toEqual([
            { role: "user", content: "Q1" },
            { role: "assistant", content: "Successful answer" },
        ]);
    });

    it("aborts on stop(), marks the question failed, and ignores a late answer", async () => {
        const deferred = createDeferred<DataAgentAnswer>();
        let capturedSignal: AbortSignal | undefined;
        const askFn = vi.fn((input: AskInput) => {
            capturedSignal = input.signal;
            return deferred.promise;
        });

        const { result } = renderHook(() => useAsk(baseContext, askFn));

        act(() => {
            result.current.stop();
        });
        expect(result.current.messages).toEqual([]);

        let sendPromise!: Promise<void>;
        act(() => {
            sendPromise = result.current.send("Pending question");
        });
        expect(capturedSignal?.aborted).toBe(false);

        act(() => {
            result.current.stop();
        });

        expect(capturedSignal?.aborted).toBe(true);
        expect(result.current.isAsking).toBe(false);
        expect(result.current.status).toBeNull();
        expect(result.current.messages).toEqual([
            { id: "1", role: "user", text: "Pending question", failed: true },
            { id: "2", role: "assistant", text: "Stopped.", isError: true },
        ]);

        await act(async () => {
            deferred.resolve(makeAnswer("Late answer"));
            await sendPromise;
        });

        expect(result.current.messages).toHaveLength(2);
    });

    it("aborts on reset(), clears messages, and ignores a late answer", async () => {
        const deferred = createDeferred<DataAgentAnswer>();
        let capturedSignal: AbortSignal | undefined;
        const askFn = vi.fn((input: AskInput) => {
            capturedSignal = input.signal;
            return deferred.promise;
        });

        const { result } = renderHook(() => useAsk(baseContext, askFn));

        let sendPromise!: Promise<void>;
        act(() => {
            sendPromise = result.current.send("Pending question");
        });

        act(() => {
            result.current.reset();
        });

        expect(capturedSignal?.aborted).toBe(true);
        expect(result.current.isAsking).toBe(false);
        expect(result.current.status).toBeNull();
        expect(result.current.messages).toEqual([]);

        await act(async () => {
            deferred.resolve(makeAnswer("Late answer"));
            await sendPromise;
        });

        expect(result.current.messages).toEqual([]);
    });

    it("aborts on unmount and ignores late settlement without throwing", async () => {
        const deferred = createDeferred<DataAgentAnswer>();
        let capturedSignal: AbortSignal | undefined;
        const askFn = vi.fn((input: AskInput) => {
            capturedSignal = input.signal;
            return deferred.promise;
        });

        const { result, unmount } = renderHook(() => useAsk(baseContext, askFn));

        let sendPromise!: Promise<void>;
        act(() => {
            sendPromise = result.current.send("Unmount question");
        });

        unmount();
        expect(capturedSignal?.aborted).toBe(true);

        await act(async () => {
            deferred.resolve(makeAnswer("Late answer after unmount"));
            await sendPromise;
        });
    });
});
