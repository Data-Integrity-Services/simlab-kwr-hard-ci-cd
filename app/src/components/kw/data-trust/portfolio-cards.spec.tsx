import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PortfolioCards } from "@/components/kw/data-trust/portfolio-cards";
import type { TrustRow } from "@/lib/kw/trust";

vi.mock("@/lib/kw/filters", () => ({
    useFilters: () => ({ filters: { portfolio: null, property: null, month: "2026-10-01", period: "YTD" }, page: "R8", portfolios: [], properties: [] }),
}));

const makeRow = (code: string, name: string, notClosed: number): TrustRow => ({
    code,
    name,
    status: "Green",
    reasons: "",
    lastLoad: "2026-10-15T10:00:00",
    loadAgeHours: 2,
    lastLoadStatus: "Succeeded",
    goldRefreshedAt: "2026-10-15T10:05:00",
    goldOlder: false,
    silverDQ: "Passed",
    goldDQ: "Passed",
    dqErrors: 0,
    dqWarnings: 0,
    dqInfo: 0,
    openIncidents: 0,
    lastClosed: "2026-09-01",
    notClosed,
    unmappedMTD: 0,
    snapshotAt: "2026-10-15T10:10:00",
});

describe("PortfolioCards", () => {
    it("describes properties behind the latest closed month accurately", () => {
        const { container } = render(
            <PortfolioCards
                rows={[makeRow("A", "Portfolio A", 2), makeRow("B", "Portfolio B", 1), makeRow("C", "Portfolio C", 0)]}
                isLoading={false}
                error={undefined}
            />,
        );
        expect(screen.getByText("2 properties have not closed the latest month yet")).toBeInTheDocument();
        expect(screen.getByText("1 property has not closed the latest month yet")).toBeInTheDocument();
        expect(container.textContent).not.toContain("already closed a later month");
    });
});
