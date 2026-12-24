import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { AskInput, DataAgentAnswer } from "@microsoft/rayfin-connector-fabric-dataagent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { PageId } from "@/lib/kw/constants";
import type { KwFilters } from "@/lib/kw/dax";
import { buildQuestion, suggestedQuestions, type AskContext } from "@/lib/kw/ask";
import { ask, clearThread, getChats, openChat, rememberCard, threadKey } from "@/lib/kw/ask-store";
import { Ask } from "@/pages/ask";

const mockAsk = vi.hoisted(() => vi.fn());
const mockFilterState = vi.hoisted(() => ({
    filters: {
        portfolio: "CORE",
        property: null,
        month: "2026-10-01",
        period: "YTD",
    } as KwFilters,
    page: "ASK" as PageId,
    portfolios: [
        { value: "CORE", label: "Core Residential" },
        { value: "VAL", label: "Value-Add" },
    ],
    properties: [
        { portfolio: "CORE", value: "P01", label: "Alder Court" },
        { portfolio: "VAL", value: "P02", label: "Birch Place" },
    ],
    reportingMonth: "2026-10-01" as string | null,
    firstMonth: null as string | null,
    listsError: undefined as string | undefined,
}));

vi.mock("@/lib/rayfin-client", () => ({
    getRayfinClient: () => ({
        connectors: {
            kwagent: {
                ask: mockAsk,
            },
        },
    }),
}));

vi.mock("@/lib/kw/filters", () => ({
    useFilters: () => mockFilterState,
}));

function createDeferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((res) => {
        resolve = res;
    });
    return { promise, resolve };
}

function makeAnswer(text: string): DataAgentAnswer {
    return { text, content: [{ type: "text", text }], isError: false };
}

function sendQuestion(text: string) {
    const input = screen.getByRole("textbox", { name: "Ask a question" });
    fireEvent.change(input, { target: { value: text } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
}

function expectSuggestionsVisible() {
    const starter = suggestedQuestions({
        page: "Ask the data",
        portfolio: "All portfolios",
        month: null,
    });
    for (const q of starter) {
        expect(screen.getByRole("button", { name: q })).toBeInTheDocument();
    }
}

function renderAsk() {
    return render(
        <TooltipProvider>
            <Ask />
        </TooltipProvider>,
    );
}

const cardContext: AskContext = {
    page: "Portfolio dashboard",
    pageId: "R1",
    kind: "kpi",
    metric: "NOI",
    value: "$12.4M",
    portfolio: "Core Residential (CORE)",
    month: "2026-10-01",
    period: "YTD",
};

describe("Ask page", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockFilterState.page = "ASK";
        mockFilterState.reportingMonth = "2026-10-01";
        mockFilterState.firstMonth = null;
        mockFilterState.listsError = undefined;
        mockFilterState.filters = {
            portfolio: "CORE",
            property: null,
            month: "2026-10-01",
            period: "YTD",
        };
    });

    afterEach(() => {
        getChats().forEach((c) => clearThread(c.key));
        openChat("chat|0");
    });

    it("keeps the chat running when a filter changes and notes which filters the answers are for", async () => {
        mockAsk.mockResolvedValueOnce(makeAnswer("NOI is $12.4M YTD."));

        const { rerender } = renderAsk();
        sendQuestion("What is NOI?");

        expect(await screen.findByText("NOI is $12.4M YTD.")).toBeInTheDocument();
        expect(mockAsk.mock.calls[0][0].question).toContain("Portfolio: Core Residential (CORE)");

        const changes: Array<Partial<KwFilters>> = [{ portfolio: "VAL" }, { property: "P02" }, { month: "2026-11-01" }, { period: "MTD" }];

        let asked = 0;
        for (const change of changes) {
            const deferred = createDeferred<DataAgentAnswer>();
            let capturedSignal: AbortSignal | undefined;
            mockAsk.mockImplementationOnce((input: AskInput) => {
                capturedSignal = input.signal;
                return deferred.promise;
            });

            sendQuestion("Pending question");
            asked += 1;
            expect(capturedSignal?.aborted).toBe(false);

            mockFilterState.filters = { ...mockFilterState.filters, ...change };
            rerender(
                <TooltipProvider>
                    <Ask />
                </TooltipProvider>,
            );

            expect(capturedSignal?.aborted).toBe(false);
            expect(screen.getByText("NOI is $12.4M YTD.")).toBeInTheDocument();
            expect(screen.getAllByText("Pending question")).toHaveLength(asked);
            expect(screen.getByText(/^The answers above are for /)).toBeInTheDocument();

            await act(async () => {
                deferred.resolve(makeAnswer(`Late for ${Object.keys(change)[0]}`));
                await deferred.promise;
            });
            expect(await screen.findByText(`Late for ${Object.keys(change)[0]}`)).toBeInTheDocument();
        }
    });

    it("D1: disables suggestions and Send while reporting month is loading, then enables when resolved", async () => {
        mockFilterState.filters = {
            portfolio: "CORE",
            property: null,
            month: null,
            period: "YTD",
        };
        mockFilterState.reportingMonth = null;
        mockFilterState.listsError = undefined;

        const { rerender } = renderAsk();

        expect(screen.getByRole("status")).toHaveTextContent("Loading reporting month…");
        const starter = suggestedQuestions({
            page: "Ask the data",
            pageId: "ASK",
            kind: "page",
            portfolio: "All portfolios",
            month: null,
        });
        for (const q of starter) {
            expect(screen.getByRole("button", { name: q })).toBeDisabled();
        }

        const input = screen.getByRole("textbox", { name: "Ask a question" });
        fireEvent.change(input, { target: { value: "What is NOI?" } });
        expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
        fireEvent.keyDown(input, { key: "Enter", shiftKey: false });
        expect(mockAsk).not.toHaveBeenCalled();

        mockAsk.mockResolvedValueOnce(makeAnswer("NOI is $12.4M YTD."));
        mockFilterState.filters = { ...mockFilterState.filters, month: "2026-10-01" };
        mockFilterState.reportingMonth = "2026-10-01";
        rerender(
            <TooltipProvider>
                <Ask />
            </TooltipProvider>,
        );

        expect(screen.queryByText("Loading reporting month…")).not.toBeInTheDocument();
        for (const q of starter) {
            expect(screen.getByRole("button", { name: q })).toBeEnabled();
        }
        sendQuestion("What is NOI?");
        expect(await screen.findByText("NOI is $12.4M YTD.")).toBeInTheDocument();
        expect(mockAsk).toHaveBeenCalledTimes(1);
    });

    it("renders a title-only Ask the data heading without a How to read button or subtitle", () => {
        renderAsk();

        const heading = screen.getByRole("heading", { level: 1, name: "Ask the data" });
        expect(heading.textContent).toBe("Ask the data");
        expect(screen.queryByRole("button", { name: /How to read/i })).toBeNull();
        expect(screen.queryByText(/Ask questions in plain language/i)).toBeNull();
    });

    it("D2: fills remaining height with flex-1 and min-h-0 without a fixed viewport height", () => {
        const { container } = renderAsk();
        const root = container.firstElementChild as HTMLElement;
        expect(root).toHaveClass("flex", "min-h-0", "flex-1", "flex-col", "px-6", "py-4");
        expect(root.className).not.toContain("h-[calc(100svh-8rem)]");
        expect(root.className).not.toContain("min-h-[30rem]");
    });

    it("lists a card chat in Last chats and continues it there with the card's own context", async () => {
        const cardKey = threadKey(cardContext);
        rememberCard(cardKey, { title: "NOI card", context: cardContext });
        mockAsk.mockResolvedValueOnce(makeAnswer("NOI rose 4%."));
        await ask(cardKey, "Why did NOI rise?", cardContext, mockAsk);

        renderAsk();
        const list = screen.getByRole("list", { name: "Last chats" });
        fireEvent.click(within(list).getByRole("button", { name: /NOI card/ }));

        expect(screen.getByRole("heading", { level: 2, name: "NOI card" })).toBeInTheDocument();
        expect(await screen.findByText("NOI rose 4%.")).toBeInTheDocument();

        mockAsk.mockResolvedValueOnce(makeAnswer("Mostly rent."));
        sendQuestion("Which part of it?");
        expect(await screen.findByText("Mostly rent.")).toBeInTheDocument();

        const followUp = mockAsk.mock.calls[1][0];
        expect(followUp.question).toBe(buildQuestion("Which part of it?", cardContext));
        expect(followUp.question).toContain("Metric: NOI");
        expect(followUp.question).toContain("Displayed value: $12.4M");
        expect(followUp.history).toEqual([
            { role: "user", content: "Why did NOI rise?" },
            { role: "assistant", content: "NOI rose 4%." },
        ]);
    });

    it("New chat starts an empty chat and keeps the old one in Last chats", async () => {
        mockAsk.mockResolvedValueOnce(makeAnswer("Occupancy is 94%."));
        renderAsk();
        sendQuestion("What is occupancy?");
        expect(await screen.findByText("Occupancy is 94%.")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "New chat" }));

        expectSuggestionsVisible();
        expect(screen.queryByText("Occupancy is 94%.")).not.toBeInTheDocument();
        const list = screen.getByRole("list", { name: "Last chats" });
        expect(within(list).getByText("What is occupancy?")).toBeInTheDocument();
    });
});
