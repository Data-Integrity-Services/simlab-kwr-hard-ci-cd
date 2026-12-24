import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FabricDataAgentError, type AskInput, type DataAgentAnswer } from "@microsoft/rayfin-connector-fabric-dataagent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AskChat } from "@/components/kw/ask-chat";
import { suggestedQuestions, type AskContext } from "@/lib/kw/ask";
import { clearThread } from "@/lib/kw/ask-store";

const mockAsk = vi.hoisted(() => vi.fn());

vi.mock("@/lib/rayfin-client", () => ({
    getRayfinClient: () => ({
        connectors: {
            kwagent: {
                ask: mockAsk,
            },
        },
    }),
}));

/** The store is shared by the file: each render gets its own chat key, cleared after the test. */
let keySeq = 0;
const usedKeys: string[] = [];
const freshKey = (): string => {
    const key = `ask-chat-spec|${++keySeq}`;
    usedKeys.push(key);
    return key;
};

const context: AskContext = {
    page: "Portfolio dashboard",
    portfolio: "Core Residential (CORE)",
    month: "2026-10-01",
    period: "YTD",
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

describe("AskChat", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        usedKeys.splice(0).forEach(clearThread);
    });

    it("renders 3 suggested questions when empty, the AI note, and an aria-live polite log", () => {
        render(<AskChat chatKey={freshKey()} context={context} />);

        const log = screen.getByRole("log", { name: "Conversation" });
        expect(log).toHaveAttribute("aria-live", "polite");

        for (const q of suggestedQuestions(context)) {
            expect(screen.getByRole("button", { name: q })).toBeInTheDocument();
        }
        expect(screen.getByText("Answers are written by AI. Check important numbers on the pages.")).toBeInTheDocument();
    });

    it("sends when clicking a suggestion or pressing Enter, and ignores Shift+Enter", async () => {
        mockAsk.mockResolvedValue(makeAnswer("Occupancy is 94.2%."));
        render(<AskChat chatKey={freshKey()} context={context} />);

        const firstSuggestion = suggestedQuestions(context)[0];
        fireEvent.click(screen.getByRole("button", { name: firstSuggestion }));

        await waitFor(() => {
            expect(mockAsk).toHaveBeenCalledTimes(1);
        });
        expect(await screen.findByText("Occupancy is 94.2%.")).toBeInTheDocument();

        const input = screen.getByRole("textbox", { name: "Ask a question" });
        fireEvent.change(input, { target: { value: "Line 1" } });
        fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
        expect(mockAsk).toHaveBeenCalledTimes(1);

        fireEvent.change(input, { target: { value: "Follow-up question" } });
        fireEvent.keyDown(input, { key: "Enter", shiftKey: false });

        await waitFor(() => {
            expect(mockAsk).toHaveBeenCalledTimes(2);
        });
        expect(mockAsk.mock.calls[1][0].question).toContain("Question: Follow-up question");
    });

    it("shows progress status and Stop button while waiting, and aborts when stopped", async () => {
        const deferred = createDeferred<DataAgentAnswer>();
        let capturedInput: AskInput | undefined;
        mockAsk.mockImplementation((input: AskInput) => {
            capturedInput = input;
            return deferred.promise;
        });

        render(<AskChat chatKey={freshKey()} context={context} />);

        const input = screen.getByRole("textbox", { name: "Ask a question" });
        fireEvent.change(input, { target: { value: "Why did NOI move?" } });
        fireEvent.keyDown(input, { key: "Enter", shiftKey: false });

        expect(screen.getByRole("status")).toHaveTextContent("Asking the data agent…");
        expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();

        act(() => {
            capturedInput?.onProgress?.({
                taskId: "task-1",
                status: "working",
                statusMessage: "Running DAX query…",
                elapsedMs: 250,
                attempt: 1,
            });
        });
        expect(screen.getByRole("status")).toHaveTextContent("Running DAX query…");

        fireEvent.click(screen.getByRole("button", { name: "Stop" }));
        expect(capturedInput?.signal?.aborted).toBe(true);
        expect(screen.getByText("Stopped.")).toBeInTheDocument();

        await act(async () => {
            deferred.resolve(makeAnswer("Late answer"));
            await deferred.promise;
        });
        expect(screen.queryByText("Late answer")).not.toBeInTheDocument();
    });

    it("renders HTML-like answer text literally without injecting DOM elements", async () => {
        const payload = "Result: <b>x</b> and <script>alert(1)</script>";
        mockAsk.mockResolvedValue(
            makeAnswer(payload, { deepLinkUrl: "https://app.fabric.microsoft.com/groups/1/agents/2" }),
        );

        const { container } = render(<AskChat chatKey={freshKey()} context={context} />);
        const input = screen.getByRole("textbox", { name: "Ask a question" });
        fireEvent.change(input, { target: { value: "Test HTML safety" } });
        fireEvent.click(screen.getByRole("button", { name: "Send" }));

        expect(await screen.findByText(payload)).toBeInTheDocument();
        expect(container.querySelector("b")).toBeNull();
        expect(container.querySelector("script")).toBeNull();

        const link = screen.getByRole("link", { name: "Open in Fabric" });
        expect(link).toHaveAttribute("href", "https://app.fabric.microsoft.com/groups/1/agents/2");
        expect(link).toHaveAttribute("target", "_blank");
        expect(link).toHaveAttribute("rel", "noopener noreferrer");
    });

    it("renders error styling and a Try again button that re-sends the question", async () => {
        mockAsk
            .mockRejectedValueOnce(new Error("boom"))
            .mockResolvedValueOnce(makeAnswer("Recovered answer."));

        render(<AskChat chatKey={freshKey()} context={context} />);

        const input = screen.getByRole("textbox", { name: "Ask a question" });
        fireEvent.change(input, { target: { value: "Retry me" } });
        fireEvent.click(screen.getByRole("button", { name: "Send" }));

        const errText = await screen.findByText("Something went wrong while asking the data agent. Please try again.");
        expect(errText.closest("div")).toHaveClass("text-unfavourable");

        fireEvent.click(screen.getByRole("button", { name: "Try again" }));

        await waitFor(() => {
            expect(mockAsk).toHaveBeenCalledTimes(2);
        });
        expect(mockAsk.mock.calls[1][0].question).toContain("Question: Retry me");
        expect(await screen.findByText("Recovered answer.")).toBeInTheDocument();
    });

    it("moves focus to the question textarea on suggestion, Stop, Try again, and Clear, and resets suggestions on Clear", async () => {
        const deferred = createDeferred<DataAgentAnswer>();
        mockAsk
            .mockResolvedValueOnce(makeAnswer("Initial answer."))
            .mockRejectedValueOnce(new Error("boom"))
            .mockResolvedValueOnce(makeAnswer("Retried answer."))
            .mockReturnValueOnce(deferred.promise);

        render(<AskChat chatKey={freshKey()} context={context} />);

        const input = screen.getByRole("textbox", { name: "Ask a question" });
        const suggestions = suggestedQuestions(context);

        const firstSuggestionBtn = screen.getByRole("button", { name: suggestions[0] });
        firstSuggestionBtn.focus();
        fireEvent.click(firstSuggestionBtn);
        expect(input).toHaveFocus();
        expect(await screen.findByText("Initial answer.")).toBeInTheDocument();

        const clearBtn = screen.getByRole("button", { name: "Clear" });
        clearBtn.focus();
        fireEvent.click(clearBtn);
        expect(input).toHaveFocus();
        expect(screen.queryByText("Initial answer.")).not.toBeInTheDocument();
        for (const q of suggestions) {
            expect(screen.getByRole("button", { name: q })).toBeInTheDocument();
        }

        fireEvent.change(input, { target: { value: "Trigger failure" } });
        fireEvent.click(screen.getByRole("button", { name: "Send" }));
        expect(await screen.findByText("Something went wrong while asking the data agent. Please try again.")).toBeInTheDocument();

        const retryBtn = screen.getByRole("button", { name: "Try again" });
        retryBtn.focus();
        fireEvent.click(retryBtn);
        expect(input).toHaveFocus();
        expect(await screen.findByText("Retried answer.")).toBeInTheDocument();

        fireEvent.change(input, { target: { value: "In-flight question" } });
        fireEvent.click(screen.getByRole("button", { name: "Send" }));
        const stopBtn = screen.getByRole("button", { name: "Stop" });
        stopBtn.focus();
        fireEvent.click(stopBtn);
        expect(input).toHaveFocus();
        expect(screen.getByText("Stopped.")).toBeInTheDocument();

        await act(async () => {
            deferred.resolve(makeAnswer("Late answer"));
            await deferred.promise;
        });
    });

    it("does not render Open in Fabric links for unsafe URLs or error replies", async () => {
        mockAsk
            .mockResolvedValueOnce(makeAnswer("JS URL reply", { deepLinkUrl: "javascript:alert(1)" }))
            .mockResolvedValueOnce(makeAnswer("HTTP URL reply", { deepLinkUrl: "http://example.com" }))
            .mockResolvedValueOnce(
                makeAnswer("Error reply", {
                    isError: true,
                    deepLinkUrl: "https://app.fabric.microsoft.com/groups/1/agents/2",
                }),
            );

        render(<AskChat chatKey={freshKey()} context={context} />);
        const input = screen.getByRole("textbox", { name: "Ask a question" });
        const send = screen.getByRole("button", { name: "Send" });

        fireEvent.change(input, { target: { value: "Q1" } });
        fireEvent.click(send);
        expect(await screen.findByText("JS URL reply")).toBeInTheDocument();
        expect(screen.queryByRole("link", { name: "Open in Fabric" })).not.toBeInTheDocument();

        fireEvent.change(input, { target: { value: "Q2" } });
        fireEvent.click(send);
        expect(await screen.findByText("HTTP URL reply")).toBeInTheDocument();
        expect(screen.queryByRole("link", { name: "Open in Fabric" })).not.toBeInTheDocument();

        fireEvent.change(input, { target: { value: "Q3" } });
        fireEvent.click(send);
        expect(await screen.findByText("Error reply")).toBeInTheDocument();
        expect(screen.queryByRole("link", { name: "Open in Fabric" })).not.toBeInTheDocument();
    });

    it("maps FabricDataAgentError to plain English without leaking backend messages or causes", async () => {
        mockAsk.mockRejectedValueOnce(
            new FabricDataAgentError("DATA_AGENT_FORBIDDEN", "SECRET_BACKEND_MSG", {
                cause: { token: "SECRET_TOKEN" },
            }),
        );

        render(<AskChat chatKey={freshKey()} context={context} />);
        const input = screen.getByRole("textbox", { name: "Ask a question" });
        fireEvent.change(input, { target: { value: "Restricted question" } });
        fireEvent.click(screen.getByRole("button", { name: "Send" }));

        expect(
            await screen.findByText("You do not have permission to use the data agent. Ask your workspace admin for access."),
        ).toBeInTheDocument();
        expect(document.body.textContent).not.toContain("SECRET_BACKEND_MSG");
        expect(document.body.textContent).not.toContain("SECRET_TOKEN");
    });

    it("disables suggestions, Send, and Enter when disabled and displays disabledMessage", async () => {
        mockAsk.mockResolvedValueOnce(makeAnswer("Ready now."));
        const chatKey = freshKey();
        const { rerender } = render(<AskChat chatKey={chatKey} context={context} disabled disabledMessage="Loading reporting month…" />);

        expect(screen.getByRole("status")).toHaveTextContent("Loading reporting month…");
        for (const q of suggestedQuestions(context)) {
            const btn = screen.getByRole("button", { name: q });
            expect(btn).toBeDisabled();
            fireEvent.click(btn);
        }

        const input = screen.getByRole("textbox", { name: "Ask a question" });
        fireEvent.change(input, { target: { value: "Waiting question" } });
        expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
        fireEvent.keyDown(input, { key: "Enter", shiftKey: false });
        expect(mockAsk).not.toHaveBeenCalled();

        rerender(<AskChat chatKey={chatKey} context={context} disabled={false} disabledMessage="Loading reporting month…" />);
        expect(screen.queryByText("Loading reporting month…")).not.toBeInTheDocument();
        const send = screen.getByRole("button", { name: "Send" });
        expect(send).toBeEnabled();
        fireEvent.click(send);

        expect(await screen.findByText("Ready now.")).toBeInTheDocument();
        expect(mockAsk).toHaveBeenCalledTimes(1);
    });
});
