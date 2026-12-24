import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { R1_KPI_MEASURES, type KwFilters, type R1KpiKey, type TableLike } from "@/lib/kw/dax";
import { PortfolioDashboard } from "@/pages/portfolio-dashboard";

const mockAsk = vi.hoisted(() => vi.fn());
const envState = vi.hoisted(() => ({ dataAgentOn: true }));
const mockUseKwQuery = vi.hoisted(() => vi.fn());
const mockFilterState = vi.hoisted(() => ({
    filters: {
        portfolio: "CORE",
        property: null,
        month: null,
        period: "YTD",
    } as KwFilters,
    pickedMonth: null as string | null,
    portfolios: [{ value: "CORE", label: "Core Residential" }],
    properties: [{ portfolio: "CORE", value: "P01", label: "Alder Court" }],
}));

vi.mock("@microsoft/fabric-visuals", () => ({
    useCssTheme: () => ({}),
    KpiCard: ({
        header,
        callout,
    }: {
        header?: { title?: string; subtitle?: string };
        callout?: {
            metric?: { value?: number | string | null; format?: string };
            metricSubtext?: string;
            change?: { value?: number | string | null; subtext?: string };
        };
    }) => (
        <div data-testid="kpi-card">
            <span>{header?.title}</span>
            <span>{header?.subtitle}</span>
            <span>{String(callout?.metric?.value ?? "")}</span>
            {callout?.metricSubtext && <span>{callout.metricSubtext}</span>}
            {callout?.change?.subtext && <span>{callout.change.subtext}</span>}
        </div>
    ),
    VegaVisual: ({ header }: { header?: { title?: string; subtitle?: string } }) => (
        <div data-testid="vega-visual">{header?.title}</div>
    ),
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

vi.mock("@/hooks/use-kw-query", () => ({
    useKwQuery: mockUseKwQuery,
}));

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

function buildR1Table(): TableLike {
    const kpis: Record<R1KpiKey, number> = {
        revenue: 99660000,
        revenueBudget: 97300000,
        revenueVariance: 2360000,
        revenueVariancePct: 0.024,
        revenueFavourable: 1,
        opex: 38500000,
        opexBudget: 38200000,
        opexVariance: 300000,
        opexVariancePct: 0.008,
        opexFavourable: -1,
        noi: 61160000,
        noiBudget: 59100000,
        noiVariance: 2060000,
        noiVariancePct: 0.035,
        noiFavourable: 1,
        noiMargin: 0.614,
        noiMarginBudget: 0.607,
        unmapped: 0,
    };

    const kpiKeys = Object.keys(R1_KPI_MEASURES) as R1KpiKey[];
    const columns = [
        { name: "DimMonth[MonthDate]" },
        { name: "[NOI]" },
        { name: "[NOI budget]" },
        { name: "[Total revenue]" },
        { name: "[Total operating expenses]" },
        { name: "[Properties]" },
        { name: "[Period status]" },
        ...kpiKeys.map((k) => ({ name: `kpi_${k}` })),
        { name: "kpi_periodStatus" },
    ];
    const kpiValues = [...kpiKeys.map((k) => kpis[k]), "Closed"];

    return {
        columns,
        rows: [
            ["2026-09-01T00:00:00", 5900000, 5800000, 9700000, 3800000, 12, "Closed", ...kpiValues],
            ["2026-10-01T00:00:00", 6100000, 5900000, 10100000, 4000000, 12, "Closed", ...kpiValues],
        ],
    };
}

describe("PortfolioDashboard KPI cards", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        envState.dataAgentOn = true;
        mockFilterState.pickedMonth = null;
        mockFilterState.filters = {
            portfolio: "CORE",
            property: null,
            month: null,
            period: "YTD",
        };
        mockUseKwQuery.mockReturnValue({
            table: buildR1Table(),
            isLoading: false,
            error: undefined,
        });
    });

    it("uses shownMonth when pickedMonth is null and sends Total revenue context", async () => {
        mockAsk.mockResolvedValueOnce({
            text: "Rental income drove the variance.",
            content: [{ type: "text", text: "Rental income drove the variance." }],
            isError: false,
        });

        render(<PortfolioDashboard />);

        const trigger = screen.getByRole("button", { name: "Open Total revenue and ask about it" });
        trigger.focus();
        fireEvent.keyDown(trigger, { key: "Enter" });

        const dialog = screen.getByRole("dialog");
        const input = within(dialog).getByRole("textbox", { name: "Ask a question" });
        fireEvent.change(input, { target: { value: "Why is revenue above budget?" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Send" }));

        await waitFor(() => expect(mockAsk).toHaveBeenCalledTimes(1));
        const question = mockAsk.mock.calls[0][0].question as string;
        expect(question).toBe(
            [
                "Context:",
                "Page: Portfolio dashboard",
                "Portfolio: Core Residential (CORE)",
                "Month: Oct 2026 (2026-10-01)",
                "Period: YTD",
                "Metric: Total revenue",
                "Displayed value: $99.7M",
                "Details: +2.4% (+$2.4M vs budget $97.3M)",
                "",
                "Question: Why is revenue above budget?",
            ].join("\n"),
        );
        expect(await within(dialog).findByText("Rental income drove the variance.")).toBeInTheDocument();
    });

    it("includes property in context when filters.property is set", async () => {
        mockFilterState.filters = {
            portfolio: "CORE",
            property: "P01",
            month: "2026-10-01",
            period: "YTD",
        };
        mockAsk.mockResolvedValueOnce({
            text: "Alder Court margin improved by 0.7 pts.",
            content: [{ type: "text", text: "Alder Court margin improved by 0.7 pts." }],
            isError: false,
        });

        render(<PortfolioDashboard />);

        const trigger = screen.getByRole("button", { name: "Open NOI margin and ask about it" });
        trigger.focus();
        fireEvent.keyDown(trigger, { key: "Enter" });

        const dialog = screen.getByRole("dialog");
        const input = within(dialog).getByRole("textbox", { name: "Ask a question" });
        fireEvent.change(input, { target: { value: "Explain NOI margin for this property." } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Send" }));

        await waitFor(() => expect(mockAsk).toHaveBeenCalledTimes(1));
        const question = mockAsk.mock.calls[0][0].question as string;
        expect(question).toContain("Property: Alder Court (P01)");
        expect(question).toContain("Metric: NOI margin");
        expect(question).toContain("Displayed value: 61.4%");
        expect(question).toContain("Details: Budget 60.7%, +0.7 pts vs budget");
        expect(await within(dialog).findByText("Alder Court margin improved by 0.7 pts.")).toBeInTheDocument();
    });
});
