import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { readKpis } from "@/components/kw/dashboard/data";
import { DashboardKpiCards } from "@/components/kw/dashboard/kpi-cards";
import { R1_KPI_MEASURES, r1Query } from "@/lib/kw/dax";

vi.mock("@/hooks/use-kw-query", () => ({ useKwQuery: () => ({ table: undefined, isLoading: true, error: undefined }) }));

// Synthetic numbers only (no model data).
const VALUES: Partial<Record<keyof typeof R1_KPI_MEASURES, number>> = {
    revenue: 174.4e6, revenueBudget: 172.1e6, revenueVariance: 2.3e6, revenueVariancePct: 0.014, revenueFavourable: 1,
    opex: 67.6e6, opexBudget: 67.7e6, opexVariance: -0.1e6, opexVariancePct: -0.002, opexFavourable: 1,
    noi: 106.8e6, noiBudget: 104.4e6, noiVariance: 2.4e6, noiVariancePct: 0.024, noiFavourable: 1, noiMargin: 0.613, noiMarginBudget: 0.606,
    revenueLy: 172.1e6, revenueLyChange: 2.3e6, revenueLyChangePct: 0.013, opexLy: 66.6e6, opexLyChange: 0.9e6, opexLyChangePct: 0.014, noiLy: 105.5e6, noiLyChange: 1.3e6, noiLyChangePct: 0.0125, noiMarginLy: 0.609, noiMarginLyChange: 0.004,
};
const table = (keep: (k: string) => boolean) => {
    const keys = Object.keys(R1_KPI_MEASURES).filter(keep) as (keyof typeof R1_KPI_MEASURES)[];
    return { columns: [...keys.map((k) => ({ name: `[kpi_${k}]` })), { name: "[kpi_periodStatus]" }], rows: [[...keys.map((k) => VALUES[k] ?? null), "Closed"]] };
};
const show = (keep: (k: string) => boolean) => render(<TooltipProvider><DashboardKpiCards kpis={readKpis(table(keep))} trend={[]} /></TooltipProvider>);

describe("dashboard KPI cards", () => {
    it("asks the model for last year and the change, for the chosen period", () => {
        const q = r1Query({ portfolio: null, property: null, month: "2026-10-01", period: "T12" });
        for (const m of ["Total revenue", "Total operating expenses", "NOI"]) for (const k of ["LY", "change vs LY", "change % vs LY"]) expect(q).toContain(`[${m} ${k} T12]`);
    });
    it("shows the change against budget and last year; more expense is red", () => {
        show(() => true);
        expect(screen.getAllByText(/vs last year/)).toHaveLength(4);
        expect(screen.getByText("NOI margin").closest("[data-kpi]")!.textContent).toContain("▲ +0.4 ptsvs last year 60.9%");
        const opex = screen.getByText("Total operating expenses").closest("[data-kpi]")!;
        expect(opex.textContent).toContain("▲ +1.4%+$900.0K vs last year");
        expect(opex.querySelector(".text-unfavourable")?.textContent).toBe("▲ +1.4%");
    });
    it("a margin change that rounds to zero has no arrow and no colour", () => {
        const t = table(() => true);
        t.rows[0][t.columns.findIndex((c) => c.name === "[kpi_noiMarginLyChange]")] = -0.0002;
        render(<TooltipProvider><DashboardKpiCards kpis={readKpis(t)} trend={[]} /></TooltipProvider>);
        const line = screen.getByText("0.0 pts");
        expect(line.className).toContain("text-dis-muted-text");
    });
    it("hides the last-year line when the model returns blank or leaves the column out", () => {
        show((k) => !k.includes("Ly"));
        expect(screen.queryByText(/vs last year/)).toBeNull();
        expect(screen.getAllByText(/vs budget/)).toHaveLength(4);
    });
    it("returns null from readKpis for an empty table and renders a message instead of skeletons", () => {
        expect(readKpis(undefined)).toBeUndefined();
        expect(readKpis({ columns: [], rows: [] })).toBeNull();
        const { container } = render(<TooltipProvider><DashboardKpiCards kpis={null} trend={[]} /></TooltipProvider>);
        expect(screen.getByText("No data for this selection.")).toBeInTheDocument();
        expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(0);
    });
});
