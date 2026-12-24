import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import {
    FabricDataAgentError,
    type AskInput,
    type DataAgentAnswer,
    type DataAgentProgress,
} from "@microsoft/rayfin-connector-fabric-dataagent";
import { useAsk } from "@/hooks/use-ask";
import { clearThread, getThread } from "@/lib/kw/ask-store";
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

/** The store is shared by the whole file, so every test gets its own chat key and clears it afterwards. */
let keySeq = 0;
const usedKeys: string[] = [];
const freshKey = (): string => {
    const key = `use-ask-spec|${++keySeq}`;
    usedKeys.push(key);
    return key;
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

    afterEach(() => {
        usedKeys.splice(0).forEach(clearThread);
    });

    it("uses the default kwagent connector, updates progress, and stores user text", async () => {
        const key = freshKey();
        const deferred = createDeferred<DataAgentAnswer>();
        let capturedInput: AskInput | undefined;
        mockClientAsk.mockImplementation((input: AskInput) => {
            capturedInput = input;
            return deferred.promise;
        });

        const { result } = renderHook(() => useAsk(key, baseContext));

        let sendPromise!: Promise<void>;
        act(() => {
            sendPromise = result.current.send("  Why did NOI increase?  ");
        });

        expect(mockClientAsk).toHaveBeenCalledTimes(1);
        expect(result.current.isAsking).toBe(true);
        expect(result.current.status).toBe("Asking the data agent…");
        expect(result.current.messages).toMatchObject([{ role: "user", text: "Why did NOI increase?" }]);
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
        expect(result.current.messages).toMatchObject([
            { role: "user", text: "Why did NOI increase?" },
            {
                role: "assistant",
                text: "Rent growth drove the gain.",
                deepLinkUrl: "https://app.fabric.microsoft.com/r/1",
            },
        ]);
    });

    it("enforces one question at a time and ignores blank input", async () => {
        const key = freshKey();
        const deferred = createDeferred<DataAgentAnswer>();
        const askFn = vi.fn().mockReturnValue(deferred.promise);
        const { result } = renderHook(() => useAsk(key, baseContext, askFn));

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
        const key = freshKey();
        const inputs: AskInput[] = [];
        const askFn = vi.fn(async (input: AskInput) => {
            inputs.push(input);
            return makeAnswer(`Answer ${inputs.length}`);
        });

        const { result } = renderHook(() => useAsk(key, baseContext, askFn));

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
        const key = freshKey();
        const askFn = vi
            .fn()
            .mockRejectedValueOnce(new FabricDataAgentError("DATA_AGENT_TIMEOUT", "RAW_TIMEOUT_DETAIL"))
            .mockResolvedValueOnce(makeAnswer("Model error detail", { isError: true }))
            .mockResolvedValueOnce(makeAnswer("Successful answer"))
            .mockResolvedValueOnce(makeAnswer("Follow-up answer"));

        const { result } = renderHook(() => useAsk(key, baseContext, askFn));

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
        const key = freshKey();
        const deferred = createDeferred<DataAgentAnswer>();
        let capturedSignal: AbortSignal | undefined;
        const askFn = vi.fn((input: AskInput) => {
            capturedSignal = input.signal;
            return deferred.promise;
        });

        const { result } = renderHook(() => useAsk(key, baseContext, askFn));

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
        expect(result.current.messages).toMatchObject([
            { role: "user", text: "Pending question", failed: true },
            { role: "assistant", text: "Stopped.", isError: true },
        ]);

        await act(async () => {
            deferred.resolve(makeAnswer("Late answer"));
            await sendPromise;
        });

        expect(result.current.messages).toHaveLength(2);
    });

    it("aborts on reset(), clears messages, and ignores a late answer", async () => {
        const key = freshKey();
        const deferred = createDeferred<DataAgentAnswer>();
        let capturedSignal: AbortSignal | undefined;
        const askFn = vi.fn((input: AskInput) => {
            capturedSignal = input.signal;
            return deferred.promise;
        });

        const { result } = renderHook(() => useAsk(key, baseContext, askFn));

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

    it("keeps the chat running after unmount: the late answer is stored and marked unread", async () => {
        const key = freshKey();
        const deferred = createDeferred<DataAgentAnswer>();
        let capturedSignal: AbortSignal | undefined;
        const askFn = vi.fn((input: AskInput) => {
            capturedSignal = input.signal;
            return deferred.promise;
        });

        const { result, unmount } = renderHook(() => useAsk(key, baseContext, askFn));

        let sendPromise!: Promise<void>;
        act(() => {
            sendPromise = result.current.send("Unmount question");
        });

        unmount();
        expect(capturedSignal?.aborted).toBe(false);

        await act(async () => {
            deferred.resolve(makeAnswer("Late answer after unmount"));
            await sendPromise;
        });

        expect(getThread(key)).toMatchObject({
            isAsking: false,
            unread: true,
            messages: [
                { role: "user", text: "Unmount question" },
                { role: "assistant", text: "Late answer after unmount" },
            ],
        });
    });

    it("keeps the chat when the filters change: a new context does not abort or clear it", async () => {
        const key = freshKey();
        const deferred = createDeferred<DataAgentAnswer>();
        let capturedSignal: AbortSignal | undefined;
        const askFn = vi.fn((input: AskInput) => {
            capturedSignal = input.signal;
            return deferred.promise;
        });

        const { result, rerender } = renderHook(({ context }) => useAsk(key, context, askFn), {
            initialProps: { context: baseContext },
        });

        let sendPromise!: Promise<void>;
        act(() => {
            sendPromise = result.current.send("Before the filter change");
        });

        rerender({ context: { ...baseContext, month: "2026-11-01" } });
        expect(capturedSignal?.aborted).toBe(false);
        expect(result.current.isAsking).toBe(true);

        await act(async () => {
            deferred.resolve(makeAnswer("Answer for October"));
            await sendPromise;
        });
        expect(result.current.messages).toMatchObject([
            { role: "user", text: "Before the filter change" },
            { role: "assistant", text: "Answer for October" },
        ]);
    });

    it("ignores late progress, resolve, and reject from a stopped run after a new send()", async () => {
        const key = freshKey();
        const deferred1 = createDeferred<DataAgentAnswer>();
        const deferred2 = createDeferred<DataAgentAnswer>();
        const deferred3 = createDeferred<DataAgentAnswer>();
        const deferred4 = createDeferred<DataAgentAnswer>();
        const inputs: AskInput[] = [];
        const askFn = vi
            .fn()
            .mockImplementationOnce((input: AskInput) => {
                inputs.push(input);
                return deferred1.promise;
            })
            .mockImplementationOnce((input: AskInput) => {
                inputs.push(input);
                return deferred2.promise;
            })
            .mockImplementationOnce((input: AskInput) => {
                inputs.push(input);
                return deferred3.promise;
            })
            .mockImplementationOnce((input: AskInput) => {
                inputs.push(input);
                return deferred4.promise;
            });

        const { result } = renderHook(() => useAsk(key, baseContext, askFn));

        let send1!: Promise<void>;
        act(() => {
            send1 = result.current.send("Run 1");
        });
        act(() => {
            result.current.stop();
        });

        let send2!: Promise<void>;
        act(() => {
            send2 = result.current.send("Run 2");
        });
        expect(result.current.isAsking).toBe(true);
        expect(result.current.status).toBe("Asking the data agent…");

        act(() => {
            inputs[0].onProgress?.({
                taskId: "t-1",
                status: "working",
                statusMessage: "Stale progress 1",
                elapsedMs: 100,
                attempt: 1,
            });
        });
        expect(result.current.status).toBe("Asking the data agent…");

        await act(async () => {
            deferred1.resolve(makeAnswer("Stale resolve 1"));
            await send1;
        });
        expect(result.current.isAsking).toBe(true);
        expect(result.current.status).toBe("Asking the data agent…");
        expect(result.current.messages).toMatchObject([
            { role: "user", text: "Run 1", failed: true },
            { role: "assistant", text: "Stopped.", isError: true },
            { role: "user", text: "Run 2" },
        ]);

        await act(async () => {
            deferred2.resolve(makeAnswer("Fresh answer 2"));
            await send2;
        });
        expect(result.current.isAsking).toBe(false);
        expect(result.current.status).toBeNull();
        expect(result.current.messages[3]).toMatchObject({ role: "assistant", text: "Fresh answer 2" });

        let send3!: Promise<void>;
        act(() => {
            send3 = result.current.send("Run 3");
        });
        act(() => {
            result.current.stop();
        });

        let send4!: Promise<void>;
        act(() => {
            send4 = result.current.send("Run 4");
        });

        act(() => {
            inputs[2].onProgress?.({
                taskId: "t-3",
                status: "working",
                statusMessage: "Stale progress 3",
                elapsedMs: 100,
                attempt: 1,
            });
        });
        expect(result.current.status).toBe("Asking the data agent…");

        await act(async () => {
            deferred3.reject(new FabricDataAgentError("DATA_AGENT_TIMEOUT", "Stale timeout"));
            await send3;
        });
        expect(result.current.isAsking).toBe(true);
        expect(result.current.status).toBe("Asking the data agent…");
        expect(result.current.messages).toHaveLength(7);

        await act(async () => {
            deferred4.resolve(makeAnswer("Fresh answer 4"));
            await send4;
        });
        expect(result.current.isAsking).toBe(false);
        expect(result.current.status).toBeNull();
        expect(result.current.messages[7]).toMatchObject({ role: "assistant", text: "Fresh answer 4" });
    });

    it("ignores late rejection after stop() and reset()", async () => {
        const key = freshKey();
        const stoppedDeferred = createDeferred<DataAgentAnswer>();
        const resetDeferred = createDeferred<DataAgentAnswer>();
        const askFn = vi
            .fn()
            .mockReturnValueOnce(stoppedDeferred.promise)
            .mockReturnValueOnce(resetDeferred.promise);

        const { result } = renderHook(() => useAsk(key, baseContext, askFn));

        let sendStopped!: Promise<void>;
        act(() => {
            sendStopped = result.current.send("Stopped question");
        });
        act(() => {
            result.current.stop();
        });
        await act(async () => {
            stoppedDeferred.reject(new FabricDataAgentError("DATA_AGENT_TASK_CANCELLED", "cancelled"));
            await sendStopped;
        });
        expect(result.current.isAsking).toBe(false);
        expect(result.current.status).toBeNull();
        expect(result.current.messages).toMatchObject([
            { role: "user", text: "Stopped question", failed: true },
            { role: "assistant", text: "Stopped.", isError: true },
        ]);

        let sendReset!: Promise<void>;
        act(() => {
            sendReset = result.current.send("Reset question");
        });
        act(() => {
            result.current.reset();
        });
        await act(async () => {
            resetDeferred.reject(new FabricDataAgentError("DATA_AGENT_TASK_CANCELLED", "cancelled"));
            await sendReset;
        });
        expect(result.current.isAsking).toBe(false);
        expect(result.current.status).toBeNull();
        expect(result.current.messages).toEqual([]);
    });

    it("falls back when answer.text is whitespace-only for normal and error replies", async () => {
        const key = freshKey();
        const askFn = vi
            .fn()
            .mockResolvedValueOnce(makeAnswer("   \n\t  "))
            .mockResolvedValueOnce(makeAnswer("   ", { isError: true }));

        const { result } = renderHook(() => useAsk(key, baseContext, askFn));

        await act(async () => {
            await result.current.send("Q1");
        });
        expect(result.current.messages[1]).toMatchObject({
            role: "assistant",
            text: "No answer was returned.",
        });

        await act(async () => {
            await result.current.send("Q2");
        });
        expect(result.current.messages[2]).toMatchObject({ role: "user", text: "Q2", failed: true });
        expect(result.current.messages[3]).toMatchObject({
            role: "assistant",
            text: "The data agent could not answer that question. Please try again.",
            isError: true,
        });
    });

    it("maps progress statuses without statusMessage", async () => {
        const key = freshKey();
        const deferred = createDeferred<DataAgentAnswer>();
        let capturedInput: AskInput | undefined;
        const askFn = vi.fn((input: AskInput) => {
            capturedInput = input;
            return deferred.promise;
        });

        const { result } = renderHook(() => useAsk(key, baseContext, askFn));

        let sendPromise!: Promise<void>;
        act(() => {
            sendPromise = result.current.send("Check statuses");
        });

        const cases: Array<[DataAgentProgress["status"], string]> = [
            ["input_required", "Waiting for input…"],
            ["completed", "Finishing answer…"],
            ["failed", "Request failed…"],
            ["cancelled", "Cancelling…"],
        ];

        for (const [status, expected] of cases) {
            act(() => {
                capturedInput?.onProgress?.({
                    taskId: "t-1",
                    status,
                    elapsedMs: 100,
                    attempt: 1,
                });
            });
            expect(result.current.status).toBe(expected);
        }

        await act(async () => {
            deferred.resolve(makeAnswer("Done"));
            await sendPromise;
        });
    });
});
