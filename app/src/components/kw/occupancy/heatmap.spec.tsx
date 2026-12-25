import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { OccupancyHeatmap } from "@/components/kw/occupancy/heatmap";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Heatmap } from "@/lib/kw/chart-data";

vi.mock("@/lib/kw/filters", () => ({
    useFilters: () => ({ filters: { portfolio: null, property: null, month: "2026-11-01", period: "YTD" }, page: "R5", portfolios: [], properties: [] }),
}));

const HEATMAP_3X3: Heatmap = {
    months: ["2026-09-01", "2026-10-01", "2026-11-01"],
    rows: [
        { code: "P1", name: "Alder", values: [0.91, 0.92, 0.93] },
        { code: "P2", name: "Birch", values: [0.94, 0.95, 0.96] },
        { code: "P3", name: "Cedar", values: [0.88, 0.89, 0.9] },
    ],
    low: 0.88,
    high: 0.96,
};

const HEATMAP_1X1: Heatmap = {
    months: ["2026-09-01"],
    rows: [{ code: "P1", name: "Alder", values: [0.91] }],
    low: 0.91,
    high: 0.91,
};

const show = (heatmap: Heatmap, loading = false) => (
    <TooltipProvider>
        <OccupancyHeatmap heatmap={heatmap} loading={loading} />
    </TooltipProvider>
);

describe("OccupancyHeatmap", () => {
    it("clears the tooltip across loading and smaller data without throwing", () => {
        const { container, rerender } = render(show(HEATMAP_3X3));
        const cell = container.querySelector('td[data-row="2"][data-month="2"]')!;
        fireEvent.mouseOver(cell);
        expect(screen.getByText("Physical occupancy %")).toBeInTheDocument();
        expect(screen.getByText(/Nov 2026/)).toBeInTheDocument();

        rerender(show(HEATMAP_3X3, true));
        expect(screen.queryByText("Physical occupancy %")).toBeNull();

        rerender(show(HEATMAP_1X1, false));
        expect(screen.queryByText("Physical occupancy %")).toBeNull();
        expect(screen.queryByText(/Nov 2026/)).toBeNull();

        rerender(show(HEATMAP_3X3, false));
        expect(screen.queryByText("Physical occupancy %")).toBeNull();
    });

    it("guards against stale hover indices when data shrinks directly", () => {
        const { container, rerender } = render(show(HEATMAP_3X3));
        fireEvent.mouseOver(container.querySelector('td[data-row="2"][data-month="2"]')!);
        expect(screen.getByText("Physical occupancy %")).toBeInTheDocument();

        rerender(show(HEATMAP_1X1, false));
        expect(screen.queryByText("Physical occupancy %")).toBeNull();
    });
});
