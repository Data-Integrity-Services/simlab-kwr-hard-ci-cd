import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Kpi } from "@/components/kw/kpi";
import type { KwFilters } from "@/lib/kw/dax";
import type { PageId } from "@/lib/kw/filters";

const mockAsk = vi.hoisted(() => vi.fn());
const envState = vi.hoisted(() => ({ dataAgentOn: true }));
const mockFilterState = vi.hoisted(() => ({
    filters: {
        portfolio: "CORE",
        property: null,
        month: "2026-10-01",
        period: "YTD",
    } as KwFilters,
    portfolios: [{ value: "CORE", label: "Core Residential" }],
    properties: [{ portfolio: "CORE", value: "P01", label: "Alder Court" }],
    page: "R5" as PageId,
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
        };
    }) => (
        <div data-testid="kpi-card">
            <span>{header?.title}</span>
            <span>{header?.subtitle}</span>
            <span>{String(callout?.metric?.value ?? "")}</span>
            {callout?.metric?.format && <span>{callout.metric.format}</span>}
            {callout?.metricSubtext && <span>{callout.metricSubtext}</span>}
        </div>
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

describe("Kpi", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        envState.dataAgentOn = true;
        mockFilterState.page = "R5";
        mockFilterState.filters = {
            portfolio: "CORE",
            property: null,
            month: "2026-10-01",
            period: "YTD",
        };
    });

    it("opens R-5 KPI card with Enter and sends occupancy context to kwagent.ask", async () => {
        mockAsk.mockResolvedValueOnce({
            text: "Physical occupancy is 94.2% YTD.",
            content: [{ type: "text", text: "Physical occupancy is 94.2% YTD." }],
            isError: false,
        });

        render(<Kpi title="Physical occupancy %" subtitle="YTD to Oct 2026" value={0.942} format="0.0%" />);

        const trigger = screen.getByRole("button", { name: "Open Physical occupancy % and ask about it" });
        expect(trigger).toHaveAttribute("aria-label", "Open Physical occupancy % and ask about it");

        trigger.focus();
        fireEvent.keyDown(trigger, { key: "Enter" });

        const dialog = screen.getByRole("dialog");
        const input = within(dialog).getByRole("textbox", { name: "Ask a question" });
        fireEvent.change(input, { target: { value: "Which properties are below 90%?" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Send" }));

        await waitFor(() => expect(mockAsk).toHaveBeenCalledTimes(1));
        const question = mockAsk.mock.calls[0][0].question as string;
        expect(question).toContain("Page: Occupancy");
        expect(question).toContain("Metric: Physical occupancy %");
        expect(question).toContain("Displayed value: 94.2%");
        expect(question).toContain("Period: YTD");
        expect(question).toContain("Month: Oct 2026 (2026-10-01)");
        expect(question).toContain("Portfolio: Core Residential (CORE)");
        expect(await within(dialog).findByText("Physical occupancy is 94.2% YTD.")).toBeInTheDocument();
    });

    it("sends Month end period and Arrears page on R-7", async () => {
        mockFilterState.page = "R7";
        mockFilterState.filters = {
            portfolio: null,
            property: "P01",
            month: "2026-10-01",
            period: "YTD",
        };
        mockAsk.mockResolvedValueOnce({
            text: "Arrears are concentrated in former tenants.",
            content: [{ type: "text", text: "Arrears are concentrated in former tenants." }],
            isError: false,
        });

        render(
            <Kpi
                title="Total arrears"
                subtitle="at Oct 2026 month end"
                value="$1.2M"
                subtext="Unpaid balances at month end"
            />,
        );

        const trigger = screen.getByRole("button", { name: "Open Total arrears and ask about it" });
        trigger.focus();
        fireEvent.keyDown(trigger, { key: "Enter" });

        const dialog = screen.getByRole("dialog");
        const input = within(dialog).getByRole("textbox", { name: "Ask a question" });
        fireEvent.change(input, { target: { value: "What drives arrears?" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Send" }));

        await waitFor(() => expect(mockAsk).toHaveBeenCalledTimes(1));
        const question = mockAsk.mock.calls[0][0].question as string;
        expect(question).toContain("Page: Arrears");
        expect(question).toContain("Period: Month end");
        expect(question).toContain("Portfolio: All portfolios");
        expect(question).toContain("Property: Alder Court (P01)");
        expect(question).toContain("Metric: Total arrears");
        expect(question).toContain("Displayed value: $1.2M");
        expect(question).toContain("Details: Unpaid balances at month end");
        expect(await within(dialog).findByText("Arrears are concentrated in former tenants.")).toBeInTheDocument();
    });

    it("renders plain KPI card with no ask trigger when dataAgentOn is false", () => {
        envState.dataAgentOn = false;
        render(<Kpi title="Physical occupancy %" subtitle="YTD to Oct 2026" value={0.942} format="0.0%" />);

        expect(screen.getByTestId("kpi-card")).toBeInTheDocument();
        expect(screen.getByText("Physical occupancy %")).toBeInTheDocument();
        expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });
});
