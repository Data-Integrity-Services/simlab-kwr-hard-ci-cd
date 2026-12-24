import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ArrearsAgeChart } from "@/components/kw/arrears/age-chart";
import type { TenantRow } from "@/components/kw/arrears/data";
import type { IncomeStatementData } from "@/components/kw/income-statement/data";
import { StatementTable } from "@/components/kw/income-statement/statement-table";
import { OccupancyHeatmap } from "@/components/kw/occupancy/heatmap";
import { PropertyTable } from "@/components/kw/property-comparison/property-table";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Heatmap } from "@/lib/kw/chart-data";
import type { PropertyRow } from "@/lib/kw/comparison";
import { TENANT_LABEL, type PageId } from "@/lib/kw/constants";
import type { KwFilters } from "@/lib/kw/dax";
import { NO_AMOUNTS } from "@/lib/kw/statement";
import { clearThread, getChats } from "@/lib/kw/ask-store";

const mockAsk = vi.hoisted(() => vi.fn());
const mockDrillToProperty = vi.hoisted(() => vi.fn());
const mockUseKwQuery = vi.hoisted(() => vi.fn());
const envState = vi.hoisted(() => ({ dataAgentOn: true }));
const mockFilterState = vi.hoisted(() => ({
    filters: {
        portfolio: "CORE",
        property: "P01",
        month: "2026-10-01",
        period: "YTD",
    } as KwFilters,
    page: "R7" as PageId,
    portfolios: [{ value: "CORE", label: "Core Residential" }],
    properties: [{ portfolio: "CORE", value: "P01", label: "Alder Court" }],
    reportingMonth: "2026-10-01" as string | null,
    firstMonth: "2023-12-01" as string | null,
    drillToProperty: mockDrillToProperty,
}));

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
    useFilters: () => mockFilterState,
}));

vi.mock("@/hooks/use-kw-query", () => ({
    useKwQuery: mockUseKwQuery,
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

// Synthetic numbers only (no model data).
const ALL_TENANTS: TenantRow = {
    name: "All tenants",
    values: { B0_30: 100000, B31_60: 25000, B61_90: 15000, BOver90: 10000, TotalArrears: 150000, PastDue30: 50000 },
};

const TENANTS: TenantRow[] = [
    { name: TENANT_LABEL.current, values: { B0_30: 80000, B31_60: 15000, B61_90: 5000, BOver90: 0, TotalArrears: 100000, PastDue30: 20000 } },
    { name: TENANT_LABEL.former, values: { B0_30: 20000, B31_60: 10000, B61_90: 10000, BOver90: 10000, TotalArrears: 50000, PastDue30: 30000 } },
];

const HEATMAP: Heatmap = {
    months: ["2026-09-01", "2026-10-01"],
    rows: [
        { code: "P01", name: "Oak", values: [0.925, 0.94] },
        { code: "P02", name: "Elm", values: [0.9, 0.96] },
    ],
    low: 0.9,
    high: 0.96,
};

const STATEMENT: IncomeStatementData = {
    prior: { start: "2025-01-01", end: "2025-10-01" },
    hasPrior: false,
    lines: {
        "Total revenue": [{ ...NO_AMOUNTS, section: "Total revenue", code: "R1", description: "Gross rent", sort: 1, indent: 4, actual: 120000, budget: 115000, variance: 5000, variancePct: 0.043478 }],
        "Total operating expenses": [{ ...NO_AMOUNTS, section: "Total operating expenses", code: "E1", description: "Repairs", sort: 1, indent: 4, actual: 40000, budget: 42000, variance: -2000, variancePct: -0.0476 }],
        "Total below the line": [],
    },
    totals: {
        "Total revenue": { ...NO_AMOUNTS, actual: 120000, budget: 115000, variance: 5000, variancePct: 0.043478 },
        "Total operating expenses": { ...NO_AMOUNTS, actual: 40000, budget: 42000, variance: -2000, variancePct: -0.0476 },
        "Total below the line": NO_AMOUNTS,
    },
    noi: { ...NO_AMOUNTS, actual: 80000, budget: 73000, variance: 7000, variancePct: 0.09589, unmapped: 0, properties: 2, priorProperties: null, firstMonth: "2023-12-01" },
    isLoading: false,
    error: undefined,
};

const PROPERTIES: PropertyRow[] = [
    { code: "P01", name: "Oak", noi: 50000, noiBudget: 45000, noiVariance: 5000, noiVariancePct: 0.1111, noiMargin: 0.55 },
    { code: "P02", name: "Elm", noi: 30000, noiBudget: 35000, noiVariance: -5000, noiVariancePct: -0.1428, noiMargin: 0.48 },
];

function renderWithTooltips(ui: React.ReactElement) {
    return render(<TooltipProvider>{ui}</TooltipProvider>);
}

function expectAskNextToExport(title: string) {
    const askBtn = screen.getByRole("button", { name: `Ask AI: ${title}` });
    const exportBtn = screen.getByRole("button", { name: `Export: ${title}` });
    expect(askBtn).toHaveTextContent(/^Ask AI$/);
    expect(exportBtn).toHaveTextContent(/^Export$/);
    expect(askBtn.parentElement?.contains(exportBtn)).toBe(true);
    expect(askBtn.compareDocumentPosition(exportBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    return { askBtn, exportBtn };
}

function expectCleanDialog(dialog: HTMLElement, title: string) {
    expect(within(dialog).getAllByText(title)).toHaveLength(1);
    expect(dialog.querySelector("[data-slot='card']")).toBeNull();
    expect(within(dialog).queryByRole("button", { name: /Export/i })).toBeNull();
    expect(within(dialog).queryByRole("button", { name: /^About:/ })).toBeNull();
    expect(within(dialog).getByRole("textbox", { name: "Ask a question" })).toBeInTheDocument();
}

async function sendQuestion(dialog: HTMLElement, text: string) {
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Ask a question" }), { target: { value: text } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Send" }));
    await waitFor(() => expect(mockAsk).toHaveBeenCalledTimes(1));
    return mockAsk.mock.calls[0][0].question as string;
}

beforeAll(() => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 800, bottom: 400, width: 800, height: 400, toJSON: () => "" });
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
});

afterAll(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe("custom cards Ask AI integration", () => {
    afterEach(() => {
        getChats().forEach((ch) => clearThread(ch.key));
    });

    beforeEach(() => {
        vi.clearAllMocks();
        envState.dataAgentOn = true;
        mockFilterState.page = "R7";
        mockFilterState.filters = { portfolio: "CORE", property: "P01", month: "2026-10-01", period: "YTD" };
        mockUseKwQuery.mockReturnValue({ table: undefined, isLoading: false, error: undefined });
        mockAsk.mockResolvedValue({ text: "Answer.", content: [{ type: "text", text: "Answer." }], isError: false });
    });

    it("ArrearsAgeChart opens a clean chart preview dialog with R-7 Month end context and keeps tabs and Export working", async () => {
        mockFilterState.page = "R7";
        renderWithTooltips(<ArrearsAgeChart tenants={TENANTS} allTenants={ALL_TENANTS} loading={false} />);

        const { askBtn, exportBtn } = expectAskNextToExport("Arrears by age, All tenants");
        fireEvent.click(askBtn);

        const dialog = screen.getByRole("dialog");
        expect(dialog).toHaveClass("max-w-6xl");
        expectCleanDialog(dialog, "Arrears by age, All tenants");
        expect(within(dialog).queryByRole("tablist")).toBeNull();
        expect(within(dialog).getByRole("figure", { name: "Arrears by age, All tenants" })).toBeInTheDocument();
        expect(within(dialog).getByText("$150.0K")).toBeInTheDocument();
        expect(within(dialog).getByText("0-30 days")).toBeInTheDocument();

        const prompt = await sendQuestion(dialog, "Explain arrears");
        expect(prompt).toContain("Page: Arrears");
        expect(prompt).toContain("Period: Month end");
        expect(prompt).toContain("About: Days past due at the selected month end. Yellow is up to 30 days; for the rest, darker is older. Choose current or former tenants to see their mix.");
        expect(prompt).toContain("Days past due | Arrears");
        expect(prompt).toContain("0-30 days | $100,000.00");
        expect(prompt).toContain("Total arrears | $150,000.00");

        fireEvent.keyDown(dialog, { key: "Escape" });
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

        fireEvent.mouseDown(screen.getByRole("tab", { name: "Current" }), { button: 0 });
        expect(screen.getByText("Current tenants")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Ask AI: Arrears by age, Current tenants" })).toBeInTheDocument();

        fireEvent.keyDown(exportBtn, { key: "Enter" });
        expect(await screen.findByRole("menuitem", { name: "CSV" })).toBeInTheDocument();
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("OccupancyHeatmap opens a clean chart preview dialog with Monthly period on R-5 and keeps hover and Export working", async () => {
        mockFilterState.page = "R5";
        renderWithTooltips(<OccupancyHeatmap heatmap={HEATMAP} loading={false} />);

        const { askBtn, exportBtn } = expectAskNextToExport("Physical occupancy % by property and month");
        fireEvent.click(askBtn);

        const dialog = screen.getByRole("dialog");
        expect(dialog).toHaveClass("max-w-6xl");
        expectCleanDialog(dialog, "Physical occupancy % by property and month");
        expect(within(dialog).getByText("90.0%")).toBeInTheDocument();
        expect(within(dialog).getByText("96.0%")).toBeInTheDocument();
        expect(within(dialog).getByRole("table", { name: "Physical occupancy % by property and month" })).toBeInTheDocument();

        const prompt = await sendQuestion(dialog, "Which property is lowest?");
        expect(prompt).toContain("Page: Occupancy");
        expect(prompt).toContain("Period: Monthly");
        expect(prompt).toContain("About: Lowest physical occupancy in the period first. Each month on its own. A blank cell means no residential units that month.");
        expect(prompt).toMatch(/Property \| Sept? 2026 \| Oct 2026/);
        expect(prompt).toContain("Oak | 92.5% | 94.0%");

        fireEvent.keyDown(dialog, { key: "Escape" });
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

        const cell = screen.getByText("92.5");
        fireEvent.mouseOver(cell);
        expect(screen.getByText("Physical occupancy %")).toBeInTheDocument();

        fireEvent.keyDown(exportBtn, { key: "Enter" });
        expect(await screen.findByRole("menuitem", { name: "CSV" })).toBeInTheDocument();
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("StatementTable opens a title+chat table dialog with statement rows and keeps expandable accounts and Export working", async () => {
        mockFilterState.page = "R2";
        mockUseKwQuery.mockReturnValue({
            table: {
                columns: [
                    { name: "[AccountCode]" },
                    { name: "[AccountDescription]" },
                    { name: "[Actual]" },
                    { name: "[Budget]" },
                    { name: "[Variance]" },
                    { name: "[VariancePct]" },
                ],
                rows: [["4100", "Base rent", 120000, 115000, 5000, 0.043478]],
            },
            isLoading: false,
            error: undefined,
        });
        renderWithTooltips(<StatementTable {...STATEMENT} />);

        fireEvent.click(screen.getByRole("button", { name: "Gross rent" }));
        expect(await screen.findByText("4100 · Base rent")).toBeInTheDocument();
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

        const { askBtn, exportBtn } = expectAskNextToExport("Statement");
        fireEvent.click(askBtn);

        const dialog = screen.getByRole("dialog");
        expect(dialog).toHaveClass("max-w-6xl");
        expectCleanDialog(dialog, "Statement");
        const rows = within(dialog).getByRole("table", { name: "Statement" });
        expect(within(rows).getAllByText("Gross rent").length).toBeGreaterThan(0);
        expect(within(rows).getAllByText("$5,000.00")[0]).toHaveClass("text-favourable");
        expect(within(rows).getByText("4100 · Base rent")).toBeInTheDocument();
        expect(within(rows).queryByRole("button")).toBeNull();

        const prompt = await sendQuestion(dialog, "Explain revenue");
        expect(prompt).toContain("Page: Income statement");
        expect(prompt).toContain("Card: Statement");
        expect(prompt).toContain("About: Click a line to see its accounts. An export has the lines shown, with the accounts of the lines that are open.");
        expect(prompt).toContain("Section | Line | Account | Actual | Budget | Variance | Variance %");
        expect(prompt).toContain("Revenue | Gross rent | — | $120,000.00 | $115,000.00 | $5,000.00 | 4.3%");
        expect(prompt).toContain("Revenue | Gross rent | 4100 · Base rent | $120,000.00 | $115,000.00 | $5,000.00 | 4.3%");
        expect(prompt).toContain("NOI | NOI | — | $80,000.00");

        fireEvent.keyDown(dialog, { key: "Escape" });
        fireEvent.keyDown(exportBtn, { key: "Enter" });
        expect(await screen.findByRole("menuitem", { name: "CSV" })).toBeInTheDocument();
    });

    it("PropertyTable opens a title+chat table dialog without Property on R-3 and keeps row drill and Export working", async () => {
        mockFilterState.page = "R3";
        renderWithTooltips(<PropertyTable rows={PROPERTIES} />);

        fireEvent.click(screen.getByRole("link", { name: "Open the income statement for Oak" }));
        expect(mockDrillToProperty).toHaveBeenCalledWith("P01");
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

        const { askBtn, exportBtn } = expectAskNextToExport("By property");
        fireEvent.click(askBtn);

        const dialog = screen.getByRole("dialog");
        expect(dialog).toHaveClass("max-w-6xl");
        expectCleanDialog(dialog, "By property");
        const rows = within(dialog).getByRole("table", { name: "By property" });
        expect(within(rows).getByText("Oak")).toBeInTheDocument();
        expect(within(rows).getByText("$5,000.00")).toHaveClass("text-favourable");
        expect(within(rows).queryByRole("link")).toBeNull();

        const prompt = await sendQuestion(dialog, "Which property is worst?");
        expect(prompt).toContain("Page: Property comparison");
        expect(prompt).not.toContain("Property:");
        expect(prompt).toContain("Card: By property");
        expect(prompt).toContain("About: In the order chosen above. Click a row to open that property's income statement.");
        expect(prompt).toContain("Property | NOI | NOI budget | NOI variance | NOI variance % | NOI margin");
        expect(prompt).toContain("Oak | $50,000.00 | $45,000.00 | $5,000.00 | 11.1% | 55.0%");

        fireEvent.keyDown(dialog, { key: "Escape" });
        fireEvent.keyDown(exportBtn, { key: "Enter" });
        expect(await screen.findByRole("menuitem", { name: "CSV" })).toBeInTheDocument();
    });

    it("renders zero Ask AI buttons on any of the 4 cards when dataAgentOn is false", () => {
        envState.dataAgentOn = false;

        mockFilterState.page = "R7";
        const r1 = renderWithTooltips(<ArrearsAgeChart tenants={TENANTS} allTenants={ALL_TENANTS} loading={false} />);
        expect(screen.queryByRole("button", { name: /^Ask AI/ })).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: /^Export:/ })).toBeInTheDocument();
        r1.unmount();

        mockFilterState.page = "R5";
        const r2 = renderWithTooltips(<OccupancyHeatmap heatmap={HEATMAP} loading={false} />);
        expect(screen.queryByRole("button", { name: /^Ask AI/ })).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: /^Export:/ })).toBeInTheDocument();
        r2.unmount();

        mockFilterState.page = "R2";
        const r3 = renderWithTooltips(<StatementTable {...STATEMENT} />);
        expect(screen.queryByRole("button", { name: /^Ask AI/ })).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: /^Export:/ })).toBeInTheDocument();
        r3.unmount();

        mockFilterState.page = "R3";
        const r4 = renderWithTooltips(<PropertyTable rows={PROPERTIES} />);
        expect(screen.queryByRole("button", { name: /^Ask AI/ })).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: /^Export:/ })).toBeInTheDocument();
        r4.unmount();
    });
});
