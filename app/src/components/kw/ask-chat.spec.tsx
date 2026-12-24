import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { AskInput, DataAgentAnswer } from "@microsoft/rayfin-connector-fabric-dataagent";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AskChat } from "@/components/kw/ask-chat";
import { suggestedQuestions, type AskContext } from "@/lib/kw/ask";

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

    it("renders 3 suggested questions when empty, the AI note, and an aria-live polite log", () => {
        render(<AskChat context={context} />);

        const log = screen.getByRole("log", { name: "Conversation" });
        expect(log).toHaveAttribute("aria-live", "polite");

        for (const q of suggestedQuestions(context)) {
            expect(screen.getByRole("button", { name: q })).toBeInTheDocument();
        }
        expect(screen.getByText("Answers are written by AI. Check important numbers on the pages.")).toBeInTheDocument();
    });

    it("sends when clicking a suggestion or pressing Enter, and ignores Shift+Enter", async () => {
        mockAsk.mockResolvedValue(makeAnswer("Occupancy is 94.2%."));
        render(<AskChat context={context} />);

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

        render(<AskChat context={context} />);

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

        const { container } = render(<AskChat context={context} />);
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

        render(<AskChat context={context} />);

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
});
