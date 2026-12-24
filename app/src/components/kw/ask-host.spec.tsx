import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { DataAgentAnswer } from "@microsoft/rayfin-connector-fabric-dataagent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AskButton } from "@/components/kw/ask-button";
import { AskHost } from "@/components/kw/ask-host";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ask, clearThread, getActiveChat, getChats, rememberCard } from "@/lib/kw/ask-store";
import type { PageId } from "@/lib/kw/constants";
import type { KwFilters } from "@/lib/kw/dax";
import type { ExportTable } from "@/lib/kw/export";

const mockAsk = vi.hoisted(() => vi.fn());
const mockSetPage = vi.hoisted(() => vi.fn());
const mockFilterState = vi.hoisted(() => ({
    filters: { portfolio: "CORE", property: null, month: "2026-10-01", period: "YTD" } as KwFilters,
    page: "R1" as PageId,
    portfolios: [{ value: "CORE", label: "Core Residential" }],
    properties: [{ portfolio: "CORE", value: "P01", label: "Alder Court" }],
    reportingMonth: "2026-10-01" as string | null,
    firstMonth: "2023-12-01" as string | null,
    listsError: undefined as string | undefined,
    setPage: mockSetPage,
}));

vi.mock("@/lib/kw/env", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/kw/env")>();
    return { ...actual, dataAgentOn: true };
});

vi.mock("@/lib/kw/filters", () => ({
    useFilters: () => mockFilterState,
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

const table: ExportTable = {
    columns: [
        { label: "Property", kind: "text" },
        { label: "NOI", kind: "amount" },
    ],
    rows: [["Oak", 1000]],
};

function createDeferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((res) => {
        resolve = res;
    });
    return { promise, resolve };
}

function renderCardWithHost() {
    return render(
        <TooltipProvider>
            <AskButton title="NOI vs budget" kind="chart" data={() => table} preview={<p>rows</p>} />
            <AskHost />
        </TooltipProvider>,
    );
}

describe("AskHost", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockFilterState.page = "R1";
    });

    afterEach(() => {
        getChats().forEach((c) => clearThread(c.key));
    });

    it("shows the notification after a card pop-up is closed while the agent works", async () => {
        const deferred = createDeferred<DataAgentAnswer>();
        mockAsk.mockImplementation(() => deferred.promise);
        renderCardWithHost();

        fireEvent.click(screen.getByRole("button", { name: "Ask AI: NOI vs budget" }));
        const dialog = screen.getByRole("dialog");
        fireEvent.change(within(dialog).getByRole("textbox", { name: "Ask a question" }), { target: { value: "Why is NOI up?" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Send" }));
        fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /Your AI answer is ready/ })).toBeNull();

        await act(async () => {
            deferred.resolve({ text: "NOI rose 4%.", content: [{ type: "text", text: "NOI rose 4%." }], isError: false });
            await deferred.promise;
        });

        const notice = await screen.findByRole("button", { name: /Your AI answer is ready/ });
        expect(notice).toHaveTextContent("NOI vs budget · Portfolio dashboard");
    });

    it("opens the page and the card's pop-up with the question and answer when the notification is pressed", async () => {
        mockAsk.mockResolvedValue({ text: "NOI rose 4%.", content: [{ type: "text", text: "NOI rose 4%." }], isError: false });
        renderCardWithHost();

        fireEvent.click(screen.getByRole("button", { name: "Ask AI: NOI vs budget" }));
        const first = screen.getByRole("dialog");
        fireEvent.change(within(first).getByRole("textbox", { name: "Ask a question" }), { target: { value: "Why is NOI up?" } });
        fireEvent.click(within(first).getByRole("button", { name: "Send" }));
        fireEvent.click(within(first).getByRole("button", { name: "Close" }));

        fireEvent.click(await screen.findByRole("button", { name: /Your AI answer is ready/ }));

        expect(mockSetPage).toHaveBeenCalledWith("R1");
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByRole("heading", { name: "NOI vs budget" })).toBeInTheDocument();
        expect(within(dialog).getByText("Why is NOI up?")).toBeInTheDocument();
        expect(within(dialog).getByText("NOI rose 4%.")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /Your AI answer is ready/ })).toBeNull();
    });

    it("opens the chat on Ask the data when the card is not drawn any more, as after a reload", async () => {
        const context = { page: "Trend", pageId: "R4" as PageId, portfolio: "All portfolios", month: "2026-10-01" };
        rememberCard("host-spec", { title: "NOI card", context });
        render(<TooltipProvider><AskHost /></TooltipProvider>);
        await act(() => ask("host-spec", "Why?", context, vi.fn().mockResolvedValue({ text: "Because.", content: [], isError: false })));
        fireEvent.click(screen.getByRole("button", { name: /Your AI answer is ready/ }));
        expect(mockSetPage).toHaveBeenCalledWith("ASK");
        expect(getActiveChat()).toBe("host-spec");
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("removes the notification when Dismiss is pressed, without changing the page or opening a pop-up", async () => {
        mockAsk.mockResolvedValue({ text: "Done.", content: [{ type: "text", text: "Done." }], isError: false });
        renderCardWithHost();

        fireEvent.click(screen.getByRole("button", { name: "Ask AI: NOI vs budget" }));
        const dialog = screen.getByRole("dialog");
        fireEvent.change(within(dialog).getByRole("textbox", { name: "Ask a question" }), { target: { value: "Quick check" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Send" }));
        fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));

        const notice = await screen.findByRole("button", { name: /Your AI answer is ready/ });
        const notification = notice.parentElement as HTMLElement;
        fireEvent.click(within(notification).getByRole("button", { name: "Dismiss" }));

        expect(screen.queryByRole("button", { name: /Your AI answer is ready/ })).toBeNull();
        expect(mockSetPage).not.toHaveBeenCalled();
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
});
