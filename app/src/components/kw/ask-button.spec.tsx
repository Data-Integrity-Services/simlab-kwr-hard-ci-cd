import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AskTablePreview } from "@/components/kw/ask-table-preview";
import { AskButton } from "@/components/kw/ask-button";
import type { PageId } from "@/lib/kw/constants";
import type { KwFilters } from "@/lib/kw/dax";
import type { ExportTable } from "@/lib/kw/export";
import { clearThread, getChats } from "@/lib/kw/ask-store";

const mockAsk = vi.hoisted(() => vi.fn());
const envState = vi.hoisted(() => ({ dataAgentOn: true }));
const mockFilterState = vi.hoisted(() => ({
    filters: {
        portfolio: "CORE",
        property: null,
        month: "2026-10-01",
        period: "YTD",
    } as KwFilters,
    page: "R1" as PageId,
    portfolios: [{ value: "CORE", label: "Core Residential" }],
    properties: [{ portfolio: "CORE", value: "P01", label: "Alder Court" }],
    reportingMonth: "2026-10-01" as string | null,
    firstMonth: "2023-12-01" as string | null,
}));
const mockUseFilters = vi.hoisted(() => vi.fn(() => mockFilterState));

vi.mock("@/lib/kw/env", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/kw/env")>();
    return {
        ...actual,
        get dataAgentOn() {
            return envState.dataAgentOn;
        },
    };
});

vi.mock("@/lib/kw/filters", () => ({
    useFilters: mockUseFilters,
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

function makeTable(rowCount: number): ExportTable {
    return {
        columns: [
            { label: "Property", kind: "text" },
            { label: "NOI", kind: "amount" },
        ],
        rows: Array.from({ length: rowCount }, (_, i) => [`Property ${i + 1}`, (i + 1) * 1000]),
    };
}

describe("AskButton", () => {
    afterEach(() => {
        getChats().forEach((c) => clearThread(c.key));
    });

    beforeEach(() => {
        vi.clearAllMocks();
        envState.dataAgentOn = true;
        mockFilterState.page = "R1";
        mockFilterState.filters = {
            portfolio: "CORE",
            property: null,
            month: "2026-10-01",
            period: "YTD",
        };
    });

    it("opens a max-w-6xl dialog with preview, capped rows, and 3 suggestions for chart cards", async () => {
        const data = vi.fn(() => makeTable(35));
        mockAsk.mockResolvedValueOnce({
            text: "NOI grew 4%.",
            content: [{ type: "text", text: "NOI grew 4%." }],
            isError: false,
        });

        render(
            <AskButton
                title="NOI vs budget"
                help="Monthly NOI comparison"
                kind="chart"
                data={data}
                preview={<div data-testid="chart-preview">Chart SVG</div>}
            />,
        );

        expect(data).not.toHaveBeenCalled();

        const trigger = screen.getByRole("button", { name: "Ask AI: NOI vs budget" });
        expect(trigger).toHaveTextContent(/^Ask AI$/);
        fireEvent.click(trigger);

        expect(data).toHaveBeenCalledTimes(1);
        const dialog = screen.getByRole("dialog");
        expect(dialog).toHaveClass("max-w-6xl");
        expect(dialog.className).toContain("bg-white");
        expect(within(dialog).getByTestId("chart-preview")).toBeInTheDocument();
        expect(within(dialog).getAllByText("NOI vs budget")).toHaveLength(1);
        expect(dialog.querySelector("[data-slot='card']")).toBeNull();
        expect(within(dialog).queryByRole("button", { name: /Export/i })).toBeNull();

        const suggestions = within(dialog)
            .getAllByRole("button")
            .filter((b) => b.textContent !== "Close" && b.textContent !== "Send");
        expect(suggestions).toHaveLength(3);

        fireEvent.click(suggestions[0]);
        await waitFor(() => expect(mockAsk).toHaveBeenCalledTimes(1));
        const sentPrompt = mockAsk.mock.calls[0][0].question as string;
        expect(sentPrompt).toContain("Card: NOI vs budget");
        expect(sentPrompt).toContain("About: Monthly NOI comparison");
        expect(sentPrompt).toContain("Property 30 | $30,000.00");
        expect(sentPrompt).not.toContain("Property 31");
        expect(sentPrompt).toContain("... (showing 30 of 35 rows; 5 more omitted)");
    });

    it("opens a max-w-6xl dialog that shows the rows of a table card and sends them from data()", async () => {
        const data = vi.fn(() => makeTable(2));
        mockAsk.mockResolvedValueOnce({
            text: "Top property is Property 2.",
            content: [{ type: "text", text: "Top property is Property 2." }],
            isError: false,
        });

        render(
            <AskButton
                title="Property summary"
                kind="table"
                data={data}
                preview={
                    <AskTablePreview>
                        <table aria-label="Property summary">
                            <tbody>
                                <tr>
                                    <td>Property 2</td>
                                    <td>$2,000.00</td>
                                </tr>
                            </tbody>
                        </table>
                    </AskTablePreview>
                }
            />,
        );

        const trigger = screen.getByRole("button", { name: "Ask AI: Property summary" });
        expect(trigger).toHaveTextContent(/^Ask AI$/);
        fireEvent.click(trigger);

        const dialog = screen.getByRole("dialog");
        expect(dialog).toHaveClass("max-w-6xl");
        expect(dialog.className).toContain("bg-white");
        const rows = within(dialog).getByRole("table", { name: "Property summary" });
        expect(within(rows).getByText("Property 2")).toBeInTheDocument();
        expect(within(rows).getByText("$2,000.00")).toBeInTheDocument();
        expect(within(dialog).getAllByText("Property summary")).toHaveLength(1);
        expect(dialog.querySelector("[data-slot='card']")).toBeNull();
        expect(within(dialog).queryByRole("button", { name: /Export/i })).toBeNull();

        const suggestions = within(dialog)
            .getAllByRole("button")
            .filter((b) => b.textContent !== "Close" && b.textContent !== "Send");
        expect(suggestions).toHaveLength(3);

        fireEvent.click(suggestions[0]);
        await waitFor(() => expect(mockAsk).toHaveBeenCalledTimes(1));
        expect(mockAsk.mock.calls[0][0].question).toContain("Property 1 | $1,000.00");
        expect(mockAsk.mock.calls[0][0].question).toContain("Property 2 | $2,000.00");
    });

    it("renders nothing on R8 Data trust, when dataAgentOn is false, or when enabled is false", () => {
        mockFilterState.page = "R8";
        const { container, rerender } = render(<AskButton title="Load status" kind="table" data={() => makeTable(1)} />);
        expect(container).toBeEmptyDOMElement();

        mockFilterState.page = "R1";
        envState.dataAgentOn = false;
        mockUseFilters.mockClear();
        rerender(<AskButton title="Load status" kind="table" data={() => makeTable(1)} />);
        expect(container).toBeEmptyDOMElement();
        expect(mockUseFilters).not.toHaveBeenCalled();

        envState.dataAgentOn = true;
        rerender(<AskButton title="Load status" kind="table" data={() => makeTable(1)} enabled={false} />);
        expect(container).toBeEmptyDOMElement();
        expect(mockUseFilters).not.toHaveBeenCalled();
    });

    it("returns focus to the Ask button when closed via Escape or Close", async () => {
        render(<AskButton title="Property summary" kind="table" data={() => makeTable(1)} />);

        const trigger = screen.getByRole("button", { name: "Ask AI: Property summary" });
        expect(trigger).toHaveTextContent(/^Ask AI$/);
        fireEvent.click(trigger);

        const dialog = screen.getByRole("dialog");
        fireEvent.keyDown(dialog, { key: "Escape" });
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        await waitFor(() => expect(trigger).toHaveFocus());

        fireEvent.click(trigger);
        const reopened = screen.getByRole("dialog");
        fireEvent.click(within(reopened).getByRole("button", { name: "Close" }));
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        await waitFor(() => expect(trigger).toHaveFocus());
    });
});
