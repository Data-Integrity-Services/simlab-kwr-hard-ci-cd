import { act, fireEvent, render, screen } from "@testing-library/react";
import type { AskInput, DataAgentAnswer } from "@microsoft/rayfin-connector-fabric-dataagent";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { KwFilters } from "@/lib/kw/dax";
import { suggestedQuestions } from "@/lib/kw/ask";
import { Ask } from "@/pages/ask";

const mockAsk = vi.hoisted(() => vi.fn());
const mockFilterState = vi.hoisted(() => ({
    filters: {
        portfolio: "CORE",
        property: null,
        month: "2026-10-01",
        period: "YTD",
    } as KwFilters,
    portfolios: [
        { value: "CORE", label: "Core Residential" },
        { value: "VAL", label: "Value-Add" },
    ],
    properties: [
        { portfolio: "CORE", value: "P01", label: "Alder Court" },
        { portfolio: "VAL", value: "P02", label: "Birch Place" },
    ],
    reportingMonth: "2026-10-01",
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

describe("Ask page", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockFilterState.filters = {
            portfolio: "CORE",
            property: null,
            month: "2026-10-01",
            period: "YTD",
        };
    });

    it("sends a question, renders the answer, and resets and aborts when any filter changes", async () => {
        mockAsk.mockResolvedValueOnce({
            text: "NOI is $12.4M YTD.",
            content: [{ type: "text", text: "NOI is $12.4M YTD." }],
            isError: false,
        });

        const { rerender } = render(
            <TooltipProvider>
                <Ask />
            </TooltipProvider>,
        );
        sendQuestion("What is NOI?");

        expect(await screen.findByText("NOI is $12.4M YTD.")).toBeInTheDocument();
        expect(mockAsk.mock.calls[0][0].question).toContain("Portfolio: Core Residential (CORE)");

        const changes: Array<Partial<KwFilters>> = [
            { portfolio: "VAL" },
            { property: "P02" },
            { month: "2026-11-01" },
            { period: "MTD" },
        ];

        for (const change of changes) {
            const deferred = createDeferred<DataAgentAnswer>();
            let capturedSignal: AbortSignal | undefined;
            mockAsk.mockImplementationOnce((input: AskInput) => {
                capturedSignal = input.signal;
                return deferred.promise;
            });

            sendQuestion("Pending question");
            expect(capturedSignal?.aborted).toBe(false);

            mockFilterState.filters = { ...mockFilterState.filters, ...change };
            rerender(
                <TooltipProvider>
                    <Ask />
                </TooltipProvider>,
            );

            expect(capturedSignal?.aborted).toBe(true);
            expect(screen.queryByText("NOI is $12.4M YTD.")).not.toBeInTheDocument();
            expect(screen.queryByText("Pending question")).not.toBeInTheDocument();
            expectSuggestionsVisible();

            await act(async () => {
                deferred.resolve({ text: "Late", content: [{ type: "text", text: "Late" }], isError: false });
                await deferred.promise;
            });
        }
    });
});
