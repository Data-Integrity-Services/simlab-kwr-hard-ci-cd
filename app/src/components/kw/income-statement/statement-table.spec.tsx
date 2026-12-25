import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IncomeStatementData } from "@/components/kw/income-statement/data";
import { StatementTable } from "@/components/kw/income-statement/statement-table";
import { TooltipProvider } from "@/components/ui/tooltip";
import { NO_AMOUNTS } from "@/lib/kw/statement";

const useKwQuery = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-kw-query", () => ({ useKwQuery, retryFailedQueries: vi.fn() }));
vi.mock("@/lib/kw/filters", () => ({
    useFilters: () => ({ filters: { portfolio: null, property: null, month: "2026-10-01", period: "YTD" }, page: "R2", portfolios: [], properties: [] }),
}));

const amounts = { ...NO_AMOUNTS, actual: 100, budget: 90, variance: 10, variancePct: 0.1 };
const baseData: IncomeStatementData = {
    prior: null,
    hasPrior: false,
    lines: {
        "Total revenue": [{ ...amounts, section: "Total revenue", code: "R1", description: "Rent", sort: 1, indent: 4 }],
        "Total operating expenses": [],
        "Total below the line": [],
    },
    totals: { "Total revenue": amounts, "Total operating expenses": NO_AMOUNTS, "Total below the line": NO_AMOUNTS },
    noi: { ...amounts, unmapped: 0, properties: null, priorProperties: null, firstMonth: null },
    isLoading: false,
    error: undefined,
};

const accountsTable = {
    columns: ["AccountCode", "AccountDescription", "Actual", "Budget", "Variance", "VariancePct"].map((name) => ({ name: `[${name}]` })),
    rows: [["4000", "Gross rent", 100, 90, 10, 0.1]],
};

beforeEach(() => {
    useKwQuery.mockReset();
    useKwQuery.mockReturnValue({ table: undefined, isLoading: false, error: undefined });
});

const renderStatement = (overrides: Partial<IncomeStatementData> = {}) =>
    render(
        <TooltipProvider>
            <StatementTable {...baseData} {...overrides} />
        </TooltipProvider>,
    );

describe("StatementTable export state", () => {
    it("disables Export when main error is set", () => {
        renderStatement({ error: "query: main failed" });
        const button = screen.getByRole("button", { name: "Export: Statement" });
        expect(button).toBeDisabled();
        expect(button).toHaveAttribute("title", "Export is unavailable because loading failed");
    });

    it("disables Export when empty", () => {
        renderStatement({
            lines: { "Total revenue": [], "Total operating expenses": [], "Total below the line": [] },
            noi: undefined,
        });
        const button = screen.getByRole("button", { name: "Export: Statement" });
        expect(button).toBeDisabled();
        expect(button).toHaveAttribute("title", "No rows to export");
    });

    it("disables Export while an expanded line's accounts load, and enables it once loaded", () => {
        useKwQuery.mockReturnValue({ table: undefined, isLoading: true, error: undefined });
        const { rerender } = renderStatement();
        const button = () => screen.getByRole("button", { name: "Export: Statement" });
        expect(button()).toBeEnabled();

        fireEvent.click(screen.getByRole("button", { name: "Rent" }));
        expect(button()).toBeDisabled();
        expect(button()).toHaveAttribute("title", "Export is unavailable while data is loading");

        useKwQuery.mockReturnValue({ table: accountsTable, isLoading: false, error: undefined });
        rerender(
            <TooltipProvider>
                <StatementTable {...baseData} />
            </TooltipProvider>,
        );
        expect(screen.getByText("4000 · Gross rent")).toBeInTheDocument();
        expect(button()).toBeEnabled();
        expect(button()).not.toHaveAttribute("title");
    });

    it("disables Export when an expanded line's accounts fail, and recovers when collapsed", () => {
        useKwQuery.mockReturnValue({ table: undefined, isLoading: false, error: "query: accounts failed" });
        renderStatement();
        const button = () => screen.getByRole("button", { name: "Export: Statement" });

        fireEvent.click(screen.getByRole("button", { name: "Rent" }));
        expect(button()).toBeDisabled();
        expect(button()).toHaveAttribute("title", "Export is unavailable because loading failed");

        fireEvent.click(screen.getByRole("button", { name: "Rent" }));
        expect(button()).toBeEnabled();
    });
});
